import type { Tables } from "@/integrations/supabase/types";
import { matchesImportValue } from "./inventory-import";

type Product = Tables<"products">;
type ProductValues = {
  name: string;
  code: string;
  unit: string;
  price: number;
  category_id: string;
  warehouse_id: string;
  barcode?: string;
  custom_barcode?: string;
  cost?: number;
  price_wholesale?: number;
  price_half?: number;
  price_bulk?: number;
  reorder_level?: number;
  reorder_qty?: number;
};

export type CsvEntry = {
  rowNumber: number;
  values: ProductValues;
  productId?: string | undefined;
  updatedAt?: string | undefined;
  expectedValues?: Record<string, unknown> | undefined;
  changedFields: string[];
};

const required = ["name", "code", "unit", "price", "category_id", "warehouse_id"] as const;
const numeric = [
  "price",
  "cost",
  "price_wholesale",
  "price_half",
  "price_bulk",
  "reorder_level",
  "reorder_qty",
] as const;
const optionalText = ["barcode", "custom_barcode"] as const;
const priceFields = new Set(["price", "cost", "price_wholesale", "price_half", "price_bulk"]);
export const MAX_CSV_ROWS = 1000;

type CsvRow = { rowNumber: number; cells: string[] };

/** Parse quoted CSV fields without treating barcodes and codes as numbers. */
export function parseInventoryCsv(text: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let field = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  let line = 1;
  let rowNumber = 1;
  const finishField = () => {
    cells.push(field.trim());
    field = "";
    state = "plain";
  };
  const finishRow = () => {
    finishField();
    if (cells.some((value) => value !== "")) rows.push({ rowNumber, cells });
    cells = [];
  };
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (state === "quoted") {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else state = "closed";
      } else if (char === "\r" || char === "\n") {
        if (char === "\r" && text[i + 1] === "\n") i++;
        field += "\n";
        line++;
      } else field += char;
      continue;
    }
    if (char === "," || char === "\r" || char === "\n") {
      if (char === ",") finishField();
      else {
        if (char === "\r" && text[i + 1] === "\n") i++;
        finishRow();
        line++;
        rowNumber = line;
      }
    } else if (state === "closed") {
      if (!/\s/.test(char)) throw new Error(`الصف ${rowNumber}: صيغة CSV غير صالحة.`);
    } else if (char === '"') {
      if (field.trim()) throw new Error(`الصف ${rowNumber}: صيغة CSV غير صالحة.`);
      field = "";
      state = "quoted";
    } else field += char;
  }
  if (state === "quoted") throw new Error(`الصف ${rowNumber}: علامة اقتباس غير مغلقة.`);
  if (field || cells.length || state === "closed") finishRow();
  return rows;
}

export function formatInventoryCsv(rows: unknown[][]): string {
  return rows
    .map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
}

export function prepareInventoryCsv(
  text: string,
  products: Product[],
  categories: ReadonlySet<string>,
  warehouses: ReadonlySet<string>,
  canField: (field: string) => boolean,
  canAction: (action: string) => boolean,
): { entries: CsvEntry[]; quantitiesIgnored: boolean } {
  const rows = parseInventoryCsv(text);
  if (rows.length < 2) throw new Error("ملف CSV غير صالح أو لا يحتوي على أصناف.");
  if (rows.length - 1 > MAX_CSV_ROWS) throw new Error(`الحد الأقصى ${MAX_CSV_ROWS} صف لكل ملف.`);
  const headers = rows[0]!.cells;
  if (new Set(headers).size !== headers.length || !required.every((key) => headers.includes(key)))
    throw new Error("لا تتطابق أعمدة الملف مع قالب CSV أو توجد أعمدة مكررة.");
  if (!canField("code")) throw new Error("تحتاج صلاحية عرض الكود لمطابقة الأصناف بأمان.");
  const byCode = new Map(
    products.filter((product) => product.code).map((product) => [product.code!, product]),
  );
  const barcodeOwners = {
    barcode: new Map(
      products
        .filter((product) => product.barcode)
        .map((product) => [product.barcode!, product.id]),
    ),
    custom_barcode: new Map(
      products
        .filter((product) => product.custom_barcode)
        .map((product) => [product.custom_barcode!, product.id]),
    ),
  };
  const seen = new Set<string>();
  const seenBarcodes = { barcode: new Set<string>(), custom_barcode: new Set<string>() };
  const entries = rows.slice(1).map(({ rowNumber, cells }): CsvEntry => {
    if (cells.length > headers.length) throw new Error(`الصف ${rowNumber}: عدد الأعمدة غير صحيح.`);
    const fields = Object.fromEntries(headers.map((key, index) => [key, cells[index] ?? ""]));
    for (const key of required) {
      if (!fields[key]) throw new Error(`الصف ${rowNumber}: البيانات المطلوبة ناقصة (${key}).`);
      if (!canField(key)) throw new Error(`الصف ${rowNumber}: لا تملك صلاحية الحقل ${key}.`);
    }
    const code = fields["code"]!;
    if (seen.has(code)) throw new Error(`الصف ${rowNumber}: كود الصنف مكرر في الملف.`);
    seen.add(code);
    const existing = byCode.get(code);
    if (existing && !existing.updated_at)
      throw new Error(`الصف ${rowNumber}: تعذّر التحقق من إصدار الصنف.`);
    if (!canAction(existing ? "inventory.edit" : "inventory.create"))
      throw new Error(`الصف ${rowNumber}: لا تملك صلاحية ${existing ? "تعديل" : "إضافة"} الصنف.`);
    const numberValue = (key: (typeof numeric)[number]): number | undefined => {
      const raw = fields[key];
      if (!raw && key !== "price") return undefined;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || (key === "price" && value <= 0))
        throw new Error(`الصف ${rowNumber}: قيمة ${key} غير صالحة.`);
      return value;
    };
    const values: ProductValues = {
      name: fields["name"]!,
      code,
      unit: fields["unit"]!,
      price: numberValue("price")!,
      category_id: fields["category_id"]!,
      warehouse_id: fields["warehouse_id"]!,
    };
    if (!categories.has(values.category_id) || !warehouses.has(values.warehouse_id))
      throw new Error(`الصف ${rowNumber}: الفئة أو المستودع غير موجود.`);
    for (const key of optionalText) {
      const value = fields[key];
      if (value) {
        if (
          seenBarcodes[key].has(value) ||
          (barcodeOwners[key].has(value) && barcodeOwners[key].get(value) !== existing?.id)
        )
          throw new Error(`الصف ${rowNumber}: الباركود مكرر.`);
        seenBarcodes[key].add(value);
        values[key] = value;
      }
    }
    for (const key of numeric) {
      if (key === "price") continue;
      const value = numberValue(key);
      if (value !== undefined) values[key] = value;
    }
    for (const key of Object.keys(values)) {
      if (!canField(key)) throw new Error(`الصف ${rowNumber}: لا تملك صلاحية الحقل ${key}.`);
    }
    const changedFields = Object.entries(values)
      .filter(
        ([key, value]) => !existing || !matchesImportValue(existing[key as keyof Product], value),
      )
      .map(([key]) => key);
    if (changedFields.some((key) => priceFields.has(key)) && !canAction("prices.update"))
      throw new Error(`الصف ${rowNumber}: لا تملك صلاحية تغيير الأسعار.`);
    return {
      rowNumber,
      values,
      productId: existing?.id,
      updatedAt: existing?.updated_at,
      expectedValues: existing
        ? Object.fromEntries(
            Object.keys(values).map((key) => [key, existing[key as keyof Product]]),
          )
        : undefined,
      changedFields,
    };
  });
  return { entries, quantitiesIgnored: headers.includes("stock") || headers.includes("quantity") };
}

/** Ensure product identities and versions have not changed since the preview. */
export function assertCsvPreviewCurrent(entries: CsvEntry[], products: Product[]): void {
  const byCode = new Map(
    products.filter((product) => product.code).map((product) => [product.code!, product]),
  );
  for (const entry of entries) {
    const current = byCode.get(entry.values.code);
    if (
      (!entry.productId && current) ||
      (entry.productId &&
        (!current ||
          current.id !== entry.productId ||
          current.updated_at !== entry.updatedAt ||
          Object.entries(entry.expectedValues ?? {}).some(
            ([key, value]) => !matchesImportValue(current[key as keyof Product], value),
          )))
    )
      throw new Error(`الصف ${entry.rowNumber}: تغير الصنف منذ المعاينة. اختر الملف مجددًا.`);
  }
}

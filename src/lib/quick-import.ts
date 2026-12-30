import { formatInventoryCsv } from "@/lib/admin-inventory-csv";
import { dedupeDoubleBarcode } from "@/lib/barcode-dedupe";

export const INITIAL_INVENTORY_TEMPLATE_HEADERS = [
  "الاسم",
  "الباركود",
  "الكود",
  "الفئة",
  "المستودع",
  "الوحدة",
  "التكلفة",
  "سعر_البيع",
  "سعر_الجملة",
  "نصف_جملة",
  "سعر_الكمية",
  "الرف",
  "الرصيد_الافتتاحي",
] as const;

export type TemplateLookupOption = { id: string; name: string };
export type ExistingProductLookup = {
  id: string;
  code?: string | null;
  barcode?: string | null;
  custom_barcode?: string | null;
  name: string;
};

export type QuickImportRow = {
  rowNumber: number;
  name: string;
  barcode: string;
  code: string;
  categoryId: string;
  categoryName: string;
  warehouseId: string;
  warehouseName: string;
  unit: string;
  cost: number | null;
  price: number | null;
  priceWholesale: number | null;
  priceHalf: number | null;
  priceBulk: number | null;
  shelf: string;
  openingQty: number | null;
  existingProductId?: string | undefined;
  error?: string | undefined;
};

type CanonicalField =
  | "name"
  | "barcode"
  | "code"
  | "category"
  | "warehouse"
  | "unit"
  | "cost"
  | "price"
  | "price_wholesale"
  | "price_half"
  | "price_bulk"
  | "shelf"
  | "opening_qty";

const HEADER_ALIASES: Record<string, CanonicalField> = {
  // Arabic headers
  الاسم: "name",
  اسم: "name",
  "اسم الصنف": "name",
  اسم_الصنف: "name",
  الصنف: "name",
  الباركود: "barcode",
  باركود: "barcode",
  "باركود المصنع": "barcode",
  الكود: "code",
  كود: "code",
  "كود الصنف": "code",
  الفئة: "category",
  فئة: "category",
  القسم: "category",
  المستودع: "warehouse",
  مستودع: "warehouse",
  المخزن: "warehouse",
  الوحدة: "unit",
  وحدة: "unit",
  التكلفة: "cost",
  تكلفة: "cost",
  "سعر الشراء": "cost",
  سعر_الشراء: "cost",
  سعر_البيع: "price",
  "سعر البيع": "price",
  السعر: "price",
  سعر: "price",
  سعر_الجملة: "price_wholesale",
  "سعر الجملة": "price_wholesale",
  جملة: "price_wholesale",
  نصف_جملة: "price_half",
  "نصف جملة": "price_half",
  "نص جملة": "price_half",
  سعر_الكمية: "price_bulk",
  "سعر الكمية": "price_bulk",
  كمية_سعر: "price_bulk",
  الرف: "shelf",
  رف: "shelf",
  "موقع الرف": "shelf",
  موقع_الرف: "shelf",
  الرصيد_الافتتاحي: "opening_qty",
  "الرصيد الافتتاحي": "opening_qty",
  الرصيد: "opening_qty",
  الكمية: "opening_qty",
  كمية: "opening_qty",
  // English headers
  name: "name",
  product: "name",
  barcode: "barcode",
  code: "code",
  sku: "code",
  category: "category",
  category_id: "category",
  warehouse: "warehouse",
  warehouse_id: "warehouse",
  unit: "unit",
  cost: "cost",
  price: "price",
  price_wholesale: "price_wholesale",
  wholesale: "price_wholesale",
  price_half: "price_half",
  price_bulk: "price_bulk",
  shelf: "shelf",
  stock: "opening_qty",
  quantity: "opening_qty",
  opening_qty: "opening_qty",
  qty: "opening_qty",
};

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizeLookupName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseArabicNumber(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/,/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function splitDelimitedLine(line: string, delimiter: "\t" | "," | ";"): string[] {
  if (delimiter === "\t") return line.split("\t").map((c) => c.trim());
  const cells: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(field.trim());
      field = "";
    } else field += ch;
  }
  cells.push(field.trim());
  return cells;
}

export function buildInitialInventoryTemplateCsv(sample: {
  categoryName?: string | undefined;
  warehouseName?: string | undefined;
  unitName?: string | undefined;
}): string {
  const sampleRow = [
    "مثال: سكر أبيض 5 كجم",
    "628100000001",
    "",
    sample.categoryName ?? "",
    sample.warehouseName ?? "",
    sample.unitName ?? "حبة",
    "1800",
    "2200",
    "2050",
    "2100",
    "2000",
    "A1",
    "25",
  ];
  return `\uFEFF${formatInventoryCsv([[...INITIAL_INVENTORY_TEMPLATE_HEADERS], sampleRow])}`;
}

export function parsePastedInventoryTable(
  rawText: string,
  options: {
    categories: readonly TemplateLookupOption[];
    warehouses: readonly TemplateLookupOption[];
    products: readonly ExistingProductLookup[];
    defaultCategoryId: string;
    defaultWarehouseId: string;
    defaultUnit: string;
  },
): QuickImportRow[] {
  const lines = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.trim() !== "");
  if (lines.length === 0) return [];

  const first = lines[0]!;
  const delimiter: "\t" | "," | ";" = first.includes("\t")
    ? "\t"
    : first.includes(";") && !first.includes(",")
      ? ";"
      : ",";

  const firstCells = splitDelimitedLine(first, delimiter);
  const mappedHeaders = firstCells.map((cell) => {
    const key = normalizeHeader(cell);
    return HEADER_ALIASES[key] ?? HEADER_ALIASES[key.replace(/ /g, "_")] ?? null;
  });
  const hasHeaderRow = mappedHeaders.filter(Boolean).length >= 2;
  const headerMap: (CanonicalField | null)[] = hasHeaderRow
    ? mappedHeaders
    : ["name", "barcode", "price", "cost", "opening_qty", "shelf"];
  const dataLines = hasHeaderRow ? lines.slice(1) : lines;

  const catByName = new Map(options.categories.map((c) => [normalizeLookupName(c.name), c]));
  const catById = new Map(options.categories.map((c) => [c.id, c]));
  const whByName = new Map(options.warehouses.map((w) => [normalizeLookupName(w.name), w]));
  const whById = new Map(options.warehouses.map((w) => [w.id, w]));

  const prodByBarcode = new Map<string, ExistingProductLookup>();
  const prodByCode = new Map<string, ExistingProductLookup>();
  for (const p of options.products) {
    if (p.barcode?.trim()) prodByBarcode.set(p.barcode.trim(), p);
    if (p.custom_barcode?.trim()) prodByBarcode.set(p.custom_barcode.trim(), p);
    if (p.code?.trim()) prodByCode.set(p.code.trim(), p);
  }

  const seenBarcodes = new Set<string>();
  const defaultCat = catById.get(options.defaultCategoryId);
  const defaultWh = whById.get(options.defaultWarehouseId);

  return dataLines.slice(0, 500).map((line, idx) => {
    const rowNumber = hasHeaderRow ? idx + 2 : idx + 1;
    const cells = splitDelimitedLine(line, delimiter);
    const get = (field: CanonicalField): string => {
      const col = headerMap.indexOf(field);
      return col >= 0 ? (cells[col] ?? "").trim() : "";
    };

    const name = get("name");
    const rawBarcode = get("barcode");
    const barcode = rawBarcode ? dedupeDoubleBarcode(rawBarcode, null) : "";
    const code = get("code");

    const catRaw = get("category");
    const matchedCat = catRaw
      ? (catById.get(catRaw) ?? catByName.get(normalizeLookupName(catRaw)))
      : defaultCat;
    const whRaw = get("warehouse");
    const matchedWh = whRaw
      ? (whById.get(whRaw) ?? whByName.get(normalizeLookupName(whRaw)))
      : defaultWh;

    const cost = parseArabicNumber(get("cost"));
    const price = parseArabicNumber(get("price"));
    const priceWholesale = parseArabicNumber(get("price_wholesale"));
    const priceHalf = parseArabicNumber(get("price_half"));
    const priceBulk = parseArabicNumber(get("price_bulk"));
    const openingQty = parseArabicNumber(get("opening_qty"));

    const existing =
      (barcode ? prodByBarcode.get(barcode) : undefined) ??
      (code ? prodByCode.get(code) : undefined);

    const errors: string[] = [];
    if (!name && !existing) errors.push("الاسم مطلوب");
    if (price !== null && (Number.isNaN(price) || price <= 0)) errors.push("سعر البيع غير صالح");
    if (price === null && !existing) errors.push("سعر البيع مطلوب");
    if (cost !== null && (Number.isNaN(cost) || cost < 0)) errors.push("التكلفة غير صالحة");
    if (openingQty !== null && (Number.isNaN(openingQty) || openingQty < 0))
      errors.push("الرصيد غير صالح");
    if (barcode) {
      if (seenBarcodes.has(barcode)) errors.push("باركود مكرر بالجدول");
      else seenBarcodes.add(barcode);
    }

    return {
      rowNumber,
      name: name || existing?.name || "",
      barcode,
      code,
      categoryId: matchedCat?.id ?? options.defaultCategoryId,
      categoryName: matchedCat?.name ?? defaultCat?.name ?? "",
      warehouseId: matchedWh?.id ?? options.defaultWarehouseId,
      warehouseName: matchedWh?.name ?? defaultWh?.name ?? "",
      unit: get("unit") || options.defaultUnit || "حبة",
      cost: cost !== null && Number.isFinite(cost) ? cost : null,
      price: price !== null && Number.isFinite(price) ? price : null,
      priceWholesale:
        priceWholesale !== null && Number.isFinite(priceWholesale) ? priceWholesale : null,
      priceHalf: priceHalf !== null && Number.isFinite(priceHalf) ? priceHalf : null,
      priceBulk: priceBulk !== null && Number.isFinite(priceBulk) ? priceBulk : null,
      shelf: get("shelf"),
      openingQty: openingQty !== null && Number.isFinite(openingQty) ? openingQty : null,
      existingProductId: existing?.id,
      error: errors.length ? errors.join(" · ") : undefined,
    };
  });
}

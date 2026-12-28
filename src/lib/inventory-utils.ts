import type { Tables } from "@/integrations/supabase/types";
import { loadVisibleProducts } from "./visible-products";
import { unitFactor } from "./product-units";

export type Product = Tables<"products">;

export type MovementLogEntry = {
  productId: string;
  type: string;
  qty: number;
  at: string;
  note: string;
  user?: string;
};

const MOVEMENTS_STORAGE_KEY = "suhail_movements";

function isMovementLogEntry(value: unknown): value is MovementLogEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry["productId"] === "string" &&
    typeof entry["type"] === "string" &&
    typeof entry["qty"] === "number" &&
    Number.isFinite(entry["qty"]) &&
    typeof entry["at"] === "string" &&
    typeof entry["note"] === "string" &&
    (entry["user"] === undefined || typeof entry["user"] === "string")
  );
}

export function getMovements(): MovementLogEntry[] {
  const stored = localStorage.getItem(MOVEMENTS_STORAGE_KEY);
  if (stored === null) return [];

  const entries: unknown = JSON.parse(stored);
  if (!Array.isArray(entries) || !entries.every(isMovementLogEntry)) {
    throw new TypeError("Stored movement log has an invalid format");
  }
  return entries;
}

export function logMovement(productId: string, type: string, qty: number, note: string): void {
  const movements = getMovements();
  movements.push({ productId, type, qty, at: new Date().toISOString(), note });
  localStorage.setItem(MOVEMENTS_STORAGE_KEY, JSON.stringify(movements));
}

export const PRICE_TIERS = [
  { key: "price_special", label: "سعر خاص" },
  { key: "price_bulk", label: "جملة الجملة" },
  { key: "price_wholesale", label: "جملة" },
  { key: "price_half", label: "نصف جملة" },
  { key: "price", label: "تجزئة" },
] as const;
export type PriceKey = (typeof PRICE_TIERS)[number]["key"];

/** Computes the EAN-13 check digit for 12 digits and returns the full 13-digit code. */
export function ean13(d12: string): string {
  const digits = d12.padStart(12, "0");
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(digits[i]) * (i % 2 === 1 ? 3 : 1);
  return digits + ((10 - (s % 10)) % 10);
}

export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13(code.slice(0, 12)) === code;
}

/** Finds a product by any of its codes (factory barcode, generated barcode, item code) - local search. */
export function findByCode(products: Product[], code: string): Product | undefined {
  const c = code.trim();
  if (!c) return undefined;
  return products.find((p) => p.barcode === c || p.custom_barcode === c || p.code === c);
}

/** Finds matching codes in the permission-filtered product catalog. */
export async function searchProductsByCode(
  code: string,
  pageSize = 100,
): Promise<{ products: Product[]; total: number }> {
  const c = code.trim().toUpperCase();
  if (!c) return { products: [], total: 0 };

  const { data: products } = await loadVisibleProducts();

  // Client-side filter for the search code across barcode, custom_barcode, and code fields
  const filtered = products.filter(
    (p) =>
      (p.barcode ?? "").toUpperCase().includes(c) ||
      (p.custom_barcode ?? "").toUpperCase().includes(c) ||
      (p.code ?? "").toUpperCase().includes(c),
  );

  const total = filtered.length;
  return { products: filtered.slice(0, pageSize), total };
}

/** Converts a quantity entered in a unit to base units. */
export function toBaseQty(qty: number, unit: "base" | "major", packCapacity: number): number {
  return unit === "major" ? qty * (packCapacity > 0 ? packCapacity : 1) : qty;
}

/** Applies a percentage change to a price and rounds to 2 decimals. */
export function adjustPrice(price: number, percent: number): number {
  return Math.round(price * (1 + percent / 100) * 100) / 100;
}

/** Resizes an image file to a small JPEG data URL so it can be stored with the product. */
export function fileToDataUrl(file: File, max = 400): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/** Reads an Excel/CSV file into rows of header → value. */
export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const { readSheet: parse } = await import("./spreadsheet-reader");
  return parse(file);
}

export async function writeSheet(rows: Record<string, unknown>[], filename: string) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!views"] = [{ RTL: true }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  XLSX.writeFile(wb, filename);
}

export const num = (v: unknown) => {
  const n = Number(
    String(v ?? "")
      .replace(/,/g, "")
      .trim(),
  );
  return Number.isFinite(n) ? n : 0;
};
export const str = (v: unknown) => String(v ?? "").trim();

export function formatArabicNumber(num: number): string {
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("ar-EG", {
    maximumFractionDigits: 0,
    useGrouping: true,
  });
}

export function getPriceByKey(product: Product, key: PriceKey): number | undefined {
  return product[key as keyof Product] as number | undefined;
}

export function getMinimumSalePrice(
  product: Pick<Product, PriceKey | "pack_capacity">,
  unitName?: string,
): number {
  const specialPrice = Number(product.price_special);
  const minPrice = Number.isFinite(specialPrice) && specialPrice > 0 ? specialPrice : 0;
  return minPrice * (unitName ? unitFactor(product, unitName) : 1);
}

export type ExpiryStatus = "expired" | "soon" | "ok" | "none";
/** Expiry colour rule: expired = red, within 30 days = orange, otherwise green. */
export function expiryStatus(date: string | null | undefined, now = new Date()): ExpiryStatus {
  if (!date) return "none";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = date.split("-").map(Number);
  const days = Math.round((new Date(y!, m! - 1, d!).getTime() - today) / 864e5);
  return days < 0 ? "expired" : days <= 30 ? "soon" : "ok";
}

/** Stocktake difference: positive = surplus, negative = shortage. */
export function countDiff(book: number, actual: number) {
  const diff = actual - book;
  return { diff, label: diff > 0 ? "زيادة" : diff < 0 ? "نقص" : "مطابق" } as const;
}

/** Validate barcode format (EAN-13 or custom) */
export function validateBarcode(code: string): {
  valid: boolean;
  type: "ean13" | "custom" | "invalid";
  message: string;
} {
  const trimmed = code.trim();
  if (!trimmed) return { valid: false, type: "invalid", message: "رمز فارغ" };
  // Check EAN-13 (13 digits with valid check digit)
  if (/^\d{13}$/.test(trimmed)) {
    const digits = trimmed.padStart(12, "0");
    let s = 0;
    for (let i = 0; i < 12; i++) s += Number(digits[i]) * (i % 2 === 1 ? 3 : 1);
    const check = (10 - (s % 10)) % 10;
    if (check === Number(trimmed[12])) {
      return { valid: true, type: "ean13", message: "باركود صالح" };
    }
  }
  // Check custom barcode (various formats)
  if (/^[A-Z0-9-]{3,}$/i.test(trimmed)) {
    return { valid: true, type: "custom", message: "باركود صالح" };
  }
  return { valid: false, type: "invalid", message: "رمز باركود غير صالح" };
}

/** Generate test print data for thermal printer */
export function generateTestPrintData(
  customerName: string = "عميل اختباري",
  invoiceNumber: string = "TEST-001",
): string {
  const now = new Date();
  const formatArabic = (date: Date) =>
    `${date.getDate().toString().padStart(2, "0")}/${(date.getMonth() + 1).toString().padStart(2, "0")}/${date.getFullYear()}`;
  const formatTime = (date: Date) =>
    `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;

  return `
<ul style="font-family: 'IBM Plex Sans Arabic', 'Cairo', Tahoma, Arial, sans-serif; direction: rtl; line-height: 1.5; font-variant-numeric: tabular-nums;">
  <li>فاتورة تجريبية - لا تُسلم للبيع</li>
  <li>رقم الفاتورة: ${invoiceNumber}</li>
  <li>تاريخ البيع: ${formatArabic(now)}</li>
  <li>الوقت: ${formatTime(now)}</li>
  <li>العميل: ${customerName}</li>
  <li>----------------------</li>
  <li>إجمالي الفاتورة: اختبار النظام</li>
  <li>طريقة الدفع: اختبار</li>
  <li>الشعار: مختبر</li>
  <li>اسم المحل: مختبر</li>
  <li>الهاتف: مختبر</li>
</ul>
`;
}

/** Adjust invoice format settings */
export interface InvoiceFormatSettings {
  paperSize: "a4" | "a5" | "receipt_80" | "receipt_58" | "pos_58" | "custom";
  orientation: "portrait" | "landscape";
  showLogo: boolean;
  showShopName: boolean;
  showShopAddress: boolean;
  showShopPhone: boolean;
  showDateTime: boolean;
  showQrCode: boolean;
  showBarcode: boolean;
  fontSize: number;
  fontFamily:
    | "IBM Plex Sans Arabic"
    | "Cairo"
    | "Tajawal"
    | "Readex Pro"
    | "Amiri"
    | "Tahoma"
    | "TahomaClassic"
    | "Arial";
}

/** Default invoice format settings */
export const defaultInvoiceFormat: InvoiceFormatSettings = {
  paperSize: "receipt_58",
  orientation: "portrait",
  showLogo: true,
  showShopName: true,
  showShopAddress: false,
  showShopPhone: true,
  showDateTime: true,
  showQrCode: false,
  showBarcode: true,
  fontSize: 10,
  fontFamily: "IBM Plex Sans Arabic",
};

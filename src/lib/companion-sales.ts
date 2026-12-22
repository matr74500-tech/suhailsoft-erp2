import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { PRICE_TIERS } from "./inventory-utils";

type StoredLine = {
  id: string;
  product_id: string;
  quantity: number;
  unit_price_yer: number;
  price_tier: string;
  unit_name: string | null;
  line_discount_yer: number;
  note: string | null;
};

export async function persistCompanionSalesDocument(
  kind: "quote" | "order" | "delivery",
  id: string,
  header: Json,
  items: Json,
) {
  const { data, error } = await supabase.rpc("save_companion_sales_document", {
    _kind: kind,
    _id: id,
    _header: header,
    _items: items,
  });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("لم يكتمل حفظ المستند");
  return row;
}

export function restoreCompanionItems<P extends { id: string; unit: string }>(
  stored: StoredLine[],
  products: P[],
  warehouseId: string,
  headerDiscount: number,
) {
  const catalog = new Map(products.map((row) => [row.id, row]));
  let remaining = Math.max(
    0,
    headerDiscount - stored.reduce((sum, row) => sum + Number(row.line_discount_yer ?? 0), 0),
  );
  return stored.map((line) => {
    const product = catalog.get(line.product_id);
    if (!product) throw new Error("يتضمن المستند صنفًا غير متاح لصلاحياتك");
    const qty = Number(line.quantity);
    const price = Number(line.unit_price_yer);
    const recordedDiscount = Number(line.line_discount_yer ?? 0);
    const extra = Math.min(Math.max(0, qty * price - recordedDiscount), remaining);
    remaining -= extra;
    const discount = Math.round((recordedDiscount + extra) * 100) / 100;
    return {
      id: line.id,
      product,
      warehouseId,
      qty,
      price,
      tier: PRICE_TIERS.find(({ key }) => key === line.price_tier)?.key ?? "price",
      unitName: line.unit_name || product.unit,
      lineDiscountYER: discount,
      lineDiscountPct: qty * price > 0 ? (discount * 100) / (qty * price) : 0,
      note: line.note ?? "",
    };
  });
}

export function escapeCompanionPrint(value: string | null | undefined) {
  return (value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ??
      character,
  );
}

import type { Product } from "@/hooks/use-inventory";
import { normalizeArabic } from "./arabic";
const indexes = new WeakMap<Product[], Map<string, string[]>>();
export function catalogMatcher(products: Product[], query: string, details = false) {
  const term = normalizeArabic(query);
  if (!term) return () => true;
  let index = indexes.get(products);
  if (!index) {
    index = new Map(
      products.map((p) => [
        p.id,
        [p.name, p.code, p.barcode, p.custom_barcode, p.model_no, p.description].map((v) =>
          normalizeArabic(v ?? ""),
        ),
      ]),
    );
    indexes.set(products, index);
  }
  return (p: Product) =>
    index.get(p.id)?.some((value, i) => (details || i < 4) && value.includes(term)) ?? false;
}

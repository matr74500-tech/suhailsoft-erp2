import type { Product } from "@/hooks/use-inventory";
import { catalogMatcher } from "@/lib/catalog-search";
import { findByCode } from "@/lib/inventory-utils";

export type UnifiedSearchSource = "suggestion" | "enter" | "camera";

export interface UnifiedSearchResolution {
  kind: "code" | "single" | "multiple" | "none";
  product?: Product;
  matches: Product[];
  query: string;
}

/**
 * Resolves a search or barcode query against the product catalog using the
 * single shared matching engine (exact code/barcode first, then Arabic-normalized match).
 */
export function resolveUnifiedProductQuery(
  products: Product[],
  rawQuery: string,
): UnifiedSearchResolution {
  const query = rawQuery.trim();
  if (!query) {
    return { kind: "none", matches: [], query: "" };
  }
  const byCode = findByCode(products, query);
  if (byCode) {
    return { kind: "code", product: byCode, matches: [byCode], query };
  }
  const matches = products.filter(catalogMatcher(products, query));
  const firstMatch = matches[0];
  if (matches.length === 1 && firstMatch) {
    return { kind: "single", product: firstMatch, matches, query };
  }
  if (matches.length > 1) {
    return { kind: "multiple", matches, query };
  }
  return { kind: "none", matches: [], query };
}

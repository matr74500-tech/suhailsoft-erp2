import { unitsForProduct, type SaleUnit } from "@/lib/product-units";
import { resolveProductTierPrice } from "@/lib/price-tier";
import { getPriceByKey, type PriceKey } from "@/lib/inventory-utils";
import type { Product } from "@/hooks/use-inventory";

export interface ExtraUnitDef {
  name: string;
  factor?: number | null | undefined;
}

const KNOWN_EXTRA_FACTORS: Record<string, number> = {
  باكت: 10,
  باكيت: 10,
  "نص باكت": 5,
  "نص باكيت": 5,
  ربطة: 12,
  كيس: 1,
};

/**
 * Resolves the ordered list of selectable sale units for a product in an invoice line.
 * Always includes the product's base unit first, then standard conversions
 * (حبة، نص شدة، نص درزن، شدة، درزن، plus نص كرتون / كرتون if pack_capacity > 1),
 * and merges any extra configured DB units (e.g. باكت) without duplicating names.
 */
export function buildLineUnitOptions(
  product: { unit?: string | null; pack_capacity?: number | null },
  extraUnits: readonly ExtraUnitDef[] = [],
): SaleUnit[] {
  const seen = new Map<string, SaleUnit>();
  const add = (name: string | null | undefined, factor: number) => {
    const clean = (name ?? "").trim();
    if (!clean) return;
    const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
    if (!seen.has(clean)) {
      seen.set(clean, { name: clean, factor: safeFactor });
    }
  };

  // Standard built-in units first (mirrors DB sync_default_product_units)
  const standard = unitsForProduct(product);
  const baseName = (product.unit ?? "").trim();

  if (baseName) {
    const baseStandard = standard.find((u) => u.name === baseName);
    add(baseName, baseStandard?.factor ?? 1);
  }

  for (const u of standard) {
    add(u.name, u.factor);
  }

  // Merge custom units from the units catalog (e.g. باكت, علبة, طقم)
  for (const extra of extraUnits) {
    const clean = (extra.name ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    const resolvedFactor =
      typeof extra.factor === "number" && Number.isFinite(extra.factor) && extra.factor > 0
        ? extra.factor
        : (KNOWN_EXTRA_FACTORS[clean] ?? 1);
    add(clean, resolvedFactor);
  }

  return Array.from(seen.values());
}

/**
 * Returns the conversion factor for a unit name relative to the product's base unit.
 */
export function resolveLineUnitFactor(
  product: { unit?: string | null; pack_capacity?: number | null },
  unitName: string | null | undefined,
  extraUnits: readonly ExtraUnitDef[] = [],
): number {
  const options = buildLineUnitOptions(product, extraUnits);
  return options.find((u) => u.name === (unitName ?? "").trim())?.factor ?? 1;
}

/**
 * Cycles a line's unit forward or backward through its available conversion options.
 */
export function cycleLineUnit(
  product: { unit?: string | null; pack_capacity?: number | null },
  currentUnitName: string,
  extraUnits: readonly ExtraUnitDef[] = [],
  direction: "next" | "prev" = "next",
): { unitName: string; factor: number; options: SaleUnit[] } {
  const options = buildLineUnitOptions(product, extraUnits);
  if (options.length === 0) {
    return { unitName: currentUnitName || "حبة", factor: 1, options: [] };
  }
  const currentIdx = options.findIndex((u) => u.name === currentUnitName);
  const step = direction === "prev" ? -1 : 1;
  const nextIdx =
    currentIdx === -1
      ? 0
      : (currentIdx + step + options.length) % options.length;
  const picked = options[nextIdx]!;
  return { unitName: picked.name, factor: picked.factor, options };
}

/**
 * Computes the unit price when switching a cart line to a target unit while respecting
 * its active price tier and conversion factor.
 */
export function resolvePriceForUnit(
  product: Product,
  tier: PriceKey,
  targetUnitName: string,
  extraUnits: readonly ExtraUnitDef[] = [],
): { unitName: string; factor: number; price: number; tier: PriceKey } {
  const factor = resolveLineUnitFactor(product, targetUnitName, extraUnits);
  const tierResolved = resolveProductTierPrice(product, tier, targetUnitName);
  // If targetUnitName is a custom unit not present in product-units.ts, scale the base tier price by its factor.
  const standardMatch = unitsForProduct(product).some((u) => u.name === targetUnitName);
  if (standardMatch) {
    return {
      unitName: targetUnitName,
      factor,
      price: tierResolved.unitPrice,
      tier: tierResolved.tier,
    };
  }
  const basePrice = Number(getPriceByKey(product, tierResolved.tier) ?? product.price ?? 0);
  return {
    unitName: targetUnitName,
    factor,
    price: Math.round(basePrice * factor * 100) / 100,
    tier: tierResolved.tier,
  };
}

/** Fixed sale units every product has automatically; carton units follow the product's pack size. Mirrors public.sync_default_product_units. */
export const FIXED_UNITS = [
  { name: "حبة", factor: 1 },
  { name: "نص شدة", factor: 5 },
  { name: "نص درزن", factor: 6 },
  { name: "شدة", factor: 10 },
  { name: "درزن", factor: 12 },
  { name: "باكت صغير", factor: 10 },
] as const;

export type SaleUnit = { name: string; factor: number };

export type CatalogUnitLike = {
  id?: string;
  name: string;
  factor?: number | null;
  created_at?: string;
};

/**
 * Ensures the 6 official system units always appear first with their official conversion
 * factors, followed by any custom catalog units defined in the database (without duplicates).
 */
export function mergeSystemUnits<T extends CatalogUnitLike>(
  dbUnits: readonly T[] = [],
): (T | { id: string; name: string; factor: number; created_at: string })[] {
  const byName = new Map<string, T>();
  for (const u of dbUnits) {
    const clean = u.name.trim();
    if (clean && !byName.has(clean)) byName.set(clean, u);
  }
  const result: (T | { id: string; name: string; factor: number; created_at: string })[] = [];
  const used = new Set<string>();
  for (const sys of FIXED_UNITS) {
    used.add(sys.name);
    const existing = byName.get(sys.name);
    if (existing) {
      result.push({ ...existing, factor: sys.factor });
    } else {
      result.push({
        id: `system:${sys.name}`,
        name: sys.name,
        factor: sys.factor,
        created_at: "",
      });
    }
  }
  for (const u of dbUnits) {
    const clean = u.name.trim();
    if (!clean || used.has(clean)) continue;
    used.add(clean);
    result.push(u);
  }
  return result;
}

export function unitsForProduct(p: { pack_capacity?: number | null }): SaleUnit[] {
  const cap = Number(p.pack_capacity) || 1;
  const list: SaleUnit[] = FIXED_UNITS.map((u) => ({ ...u }));
  if (cap > 1) list.push({ name: "نص كرتون", factor: cap / 2 }, { name: "كرتون", factor: cap });
  return list;
}

export function unitFactor(p: { pack_capacity?: number | null }, unitName?: string | null): number {
  return unitsForProduct(p).find((u) => u.name === unitName)?.factor ?? 1;
}

export function roundQuantity(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) return 0;
  const scale = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

export function toBaseQuantity(qty: number, factor: number): number {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  return roundQuantity(qty * safeFactor, 4);
}

export type OfficialUnitBreakdownItem = {
  name: string;
  factor: number;
  amount: number;
  formatted: string;
};

export function formatUnitBalanceAmount(value: number): string {
  const rounded = roundQuantity(value, 2);
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function isSystemUnitName(name: string | null | undefined): boolean {
  const clean = (name ?? "").trim();
  if (!clean) return false;
  return FIXED_UNITS.some((u) => u.name === clean) || clean === "كرتون" || clean === "نص كرتون";
}

export type CalculatedUnitBalance = {
  unit_name: string;
  factor: number;
  balance: number;
  formatted: string;
  is_entry: boolean;
  is_base: boolean;
};

export type OpeningUnitBalanceSummary = {
  entry_unit: string;
  entry_quantity: number;
  entry_factor: number;
  base_quantity: number;
  units: CalculatedUnitBalance[];
};

/**
 * Calculates the base quantity (`حبة`) from an entry quantity and entry unit,
 * then derives the exact equivalent balance across EVERY available unit
 * (official system units + optional carton units + custom product/catalog units).
 */
export function calculateAllUnitBalances(
  enteredQty: number,
  entryUnitName: string,
  availableUnits: readonly SaleUnit[],
  packCapacity?: number | null,
): OpeningUnitBalanceSummary {
  const merged: SaleUnit[] = [];
  const seen = new Set<string>();
  const pushUnique = (name: string, factor: number) => {
    const clean = name.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    merged.push({ name: clean, factor: Number.isFinite(factor) && factor > 0 ? factor : 1 });
  };

  for (const u of unitsForProduct({ pack_capacity: packCapacity ?? null })) {
    pushUnique(u.name, u.factor);
  }
  for (const u of availableUnits) {
    pushUnique(u.name, u.factor);
  }

  const cleanEntry = entryUnitName.trim() || FIXED_UNITS[0].name;
  const entryFactor = merged.find((u) => u.name === cleanEntry)?.factor ?? 1;
  const safeEntered = Number.isFinite(enteredQty) && enteredQty > 0 ? enteredQty : 0;
  const baseQty = toBaseQuantity(safeEntered, entryFactor);

  const units: CalculatedUnitBalance[] = merged.map((u) => {
    const balance = baseQty > 0 ? roundQuantity(baseQty / u.factor, 4) : 0;
    return {
      unit_name: u.name,
      factor: u.factor,
      balance,
      formatted: formatUnitBalanceAmount(balance),
      is_entry: u.name === cleanEntry,
      is_base: u.name === FIXED_UNITS[0].name,
    };
  });

  return {
    entry_unit: cleanEntry,
    entry_quantity: safeEntered,
    entry_factor: entryFactor,
    base_quantity: baseQty,
    units,
  };
}

export function formatOfficialUnitBreakdown(
  baseQty: number,
  packCapacity?: number | null,
): OfficialUnitBreakdownItem[] {
  if (!Number.isFinite(baseQty) || baseQty <= 0) return [];
  return unitsForProduct({ pack_capacity: packCapacity ?? null }).map((u) => {
    const amount = roundQuantity(baseQty / u.factor, 2);
    return {
      name: u.name,
      factor: u.factor,
      amount,
      formatted: formatUnitBalanceAmount(amount),
    };
  });
}

/** Fixed sale units every product has; carton units follow the product's pack size. Mirrors public.sync_default_product_units. */
export const FIXED_UNITS = [
  { name: "حبة", factor: 1 },
  { name: "نص شدة", factor: 5 },
  { name: "نص درزن", factor: 6 },
  { name: "شدة", factor: 10 },
  { name: "درزن", factor: 12 },
  { name: "باكت صغير", factor: 10 },
] as const;

export type SaleUnit = { name: string; factor: number };

export function unitsForProduct(p: { pack_capacity?: number | null }): SaleUnit[] {
  const cap = Number(p.pack_capacity) || 1;
  const list: SaleUnit[] = FIXED_UNITS.map((u) => ({ ...u }));
  if (cap > 1) list.push({ name: "نص كرتون", factor: cap / 2 }, { name: "كرتون", factor: cap });
  return list;
}

export function unitFactor(p: { pack_capacity?: number | null }, unitName?: string | null): number {
  return unitsForProduct(p).find((u) => u.name === unitName)?.factor ?? 1;
}

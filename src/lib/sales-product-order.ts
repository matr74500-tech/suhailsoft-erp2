/** Preserve the current search order, putting products with stock in this warehouse first. */
export function availableProductsFirst<T>(
  products: readonly T[],
  isAvailable: (product: T) => boolean,
): T[] {
  const available: T[] = [];
  const unavailable: T[] = [];
  for (const product of products) {
    (isAvailable(product) ? available : unavailable).push(product);
  }
  return available.concat(unavailable);
}

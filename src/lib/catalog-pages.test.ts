import { it, expect } from "vitest";
import { catalogPages } from "./catalog-pages";
it("loads the last product even when Supabase caps pages below the requested size", async () => {
  const items = Array.from({ length: 10000 }, (_, i) => String(i));
  const result = await catalogPages(
    async (from) => ({ data: items.slice(from, from + 510), count: items.length, error: null }),
    (x) => x,
  );
  expect(result.data).toEqual(items);
});
it("rejects a repeated page rather than caching an incomplete inventory", async () => {
  await expect(
    catalogPages(
      async () => ({ data: ["1"], count: 2, error: null }),
      (x) => x,
    ),
  ).rejects.toThrow();
});

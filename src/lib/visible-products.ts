import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { catalogPages } from "./catalog-pages";

type Product = Tables<"products">;

// PostgREST exposes each SETOF jsonb result through pgrst_scalar. Filter and order
// the masked result rather than reading the products table.
const PRODUCT_ID = "pgrst_scalar->>id";

export function loadVisibleProducts(
  client: Pick<typeof supabase, "rpc"> = supabase,
  signal?: AbortSignal,
) {
  return catalogPages(
    async (start, end) => {
      const query = client
        .rpc("visible_products", {}, { count: "exact" })
        .order("pgrst_scalar->>name")
        .order(PRODUCT_ID)
        .range(start, end);
      const { data, error, count } = await (signal ? query.abortSignal(signal) : query);
      return { data: data as unknown as Product[] | null, error, count };
    },
    (product) => product.id,
  );
}

export async function findVisibleProduct(
  id: string,
  signal?: AbortSignal,
): Promise<Product | null> {
  const query = supabase.rpc("visible_products").eq(PRODUCT_ID, id);
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error(error.message);
  if (!data || data.length > 1) throw new Error("تعذّر التحقق من الصنف");
  return (data[0] as unknown as Product | undefined) ?? null;
}

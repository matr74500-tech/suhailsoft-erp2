-- Ensure all 6 official system units are registered in public.units
-- and automatically synced to every existing and newly created product.
INSERT INTO public.units (name, factor)
VALUES
  ('حبة', 1),
  ('نص شدة', 5),
  ('نص درزن', 6),
  ('شدة', 10),
  ('درزن', 12),
  ('باكت صغير', 10),
  ('نص كرتون', 1),
  ('كرتون', 1)
ON CONFLICT (name) DO UPDATE
SET factor = EXCLUDED.factor
WHERE public.units.name IN ('حبة', 'نص شدة', 'نص درزن', 'شدة', 'درزن', 'باكت صغير');

CREATE OR REPLACE FUNCTION public.sync_default_product_units(_product uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  cap numeric;
BEGIN
  SELECT pack_capacity INTO cap FROM public.products WHERE id = _product;

  INSERT INTO public.product_units (product_id, unit_name, factor, is_base, sort_order)
  VALUES
    (_product, 'حبة', 1, true, 0),
    (_product, 'نص شدة', 5, false, 1),
    (_product, 'نص درزن', 6, false, 2),
    (_product, 'شدة', 10, false, 3),
    (_product, 'درزن', 12, false, 4),
    (_product, 'باكت صغير', 10, false, 5)
  ON CONFLICT (product_id, unit_name) DO UPDATE
  SET
    factor = EXCLUDED.factor,
    is_base = EXCLUDED.is_base,
    sort_order = EXCLUDED.sort_order;

  IF coalesce(cap, 1) > 1 THEN
    INSERT INTO public.product_units (product_id, unit_name, factor, is_base, sort_order)
    VALUES
      (_product, 'نص كرتون', cap / 2, false, 6),
      (_product, 'كرتون', cap, false, 7)
    ON CONFLICT (product_id, unit_name) DO UPDATE
    SET
      factor = EXCLUDED.factor,
      sort_order = EXCLUDED.sort_order;
  ELSE
    DELETE FROM public.product_units
    WHERE product_id = _product AND unit_name IN ('كرتون', 'نص كرتون');
  END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION public.sync_default_product_units(uuid) FROM public, anon, authenticated;

-- Backfill all existing products so every product automatically has all 6 official units.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.products LOOP
    PERFORM public.sync_default_product_units(r.id);
  END LOOP;
END
$$;

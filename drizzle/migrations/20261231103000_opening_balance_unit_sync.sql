-- Persist opening balance entry-unit metadata and authoritative per-unit balances
-- alongside base-unit stock (in حبة) when saving product opening balances.
ALTER TABLE public.stock
  ADD COLUMN IF NOT EXISTS entry_unit text,
  ADD COLUMN IF NOT EXISTS entry_quantity numeric,
  ADD COLUMN IF NOT EXISTS entry_factor numeric,
  ADD COLUMN IF NOT EXISTS unit_balances jsonb;

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS entry_unit text,
  ADD COLUMN IF NOT EXISTS entry_quantity numeric,
  ADD COLUMN IF NOT EXISTS entry_factor numeric;

CREATE OR REPLACE FUNCTION public.save_product_opening_balances(_product uuid, _balances jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item jsonb;
  wh uuid;
  qty numeric;
  v_shelf text;
  entry_u text;
  entry_q numeric;
  entry_f numeric;
  computed_units jsonb;
BEGIN
  IF NOT public.employee_can(auth.uid(), 'pages', 'inventory')
     OR NOT public.employee_can(auth.uid(), 'actions', 'stocktake.adjust')
     OR NOT public.employee_can(auth.uid(), 'fields', 'quantity') THEN
    RAISE EXCEPTION 'غير مصرح بإدخال الأرصدة الافتتاحية';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product)
     OR jsonb_typeof(_balances) <> 'array' THEN
    RAISE EXCEPTION 'بيانات الأرصدة الافتتاحية غير صالحة';
  END IF;

  -- Ensure all official system units (and optional carton units) exist before computing balances.
  PERFORM public.sync_default_product_units(_product);

  FOR item IN SELECT value FROM jsonb_array_elements(_balances) LOOP
    wh := (item->>'warehouse_id')::uuid;
    v_shelf := nullif(btrim(coalesce(item->>'shelf', '')), '');
    entry_u := nullif(btrim(coalesce(item->>'entry_unit', '')), '');
    entry_q := nullif(item->>'entry_quantity', '')::numeric;
    entry_f := nullif(item->>'entry_factor', '')::numeric;

    -- Resolve the authoritative conversion factor when entry unit metadata is supplied.
    IF entry_u IS NOT NULL THEN
      SELECT pu.factor
      INTO entry_f
      FROM public.product_units pu
      WHERE pu.product_id = _product AND pu.unit_name = entry_u AND pu.factor > 0
      LIMIT 1;
      IF entry_f IS NULL OR entry_f <= 0 THEN
        entry_f := coalesce(nullif(item->>'entry_factor', '')::numeric, 1);
      END IF;
    END IF;

    -- Prefer explicit base quantity if already supplied; otherwise calculate from entry_quantity * entry_factor.
    qty := nullif(item->>'quantity', '')::numeric;
    IF qty IS NULL AND entry_q IS NOT NULL THEN
      qty := round(entry_q * coalesce(entry_f, 1), 4);
    END IF;
    IF entry_u IS NOT NULL AND entry_q IS NULL AND qty IS NOT NULL THEN
      entry_q := round(qty / coalesce(entry_f, 1), 4);
    END IF;

    IF wh IS NULL OR qty IS NULL OR qty < 0
       OR NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = wh) THEN
      RAISE EXCEPTION 'المستودع أو الكمية غير صالح';
    END IF;

    IF qty > 0 THEN
      PERFORM public.set_stock(_product, wh, qty, 'رصيد افتتاحي');

      -- Compute authoritative balance across every unit registered for this product.
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'unit_name', pu.unit_name,
            'factor', pu.factor,
            'balance', round(qty / pu.factor, 4)
          )
          ORDER BY pu.sort_order, pu.unit_name
        ),
        '[]'::jsonb
      )
      INTO computed_units
      FROM public.product_units pu
      WHERE pu.product_id = _product AND pu.factor > 0;

      IF computed_units = '[]'::jsonb AND jsonb_typeof(item->'unit_balances') = 'array' THEN
        computed_units := item->'unit_balances';
      END IF;

      UPDATE public.stock
      SET
        entry_unit = coalesce(entry_u, 'حبة'),
        entry_quantity = coalesce(entry_q, qty),
        entry_factor = coalesce(entry_f, 1),
        unit_balances = computed_units,
        updated_at = now()
      WHERE product_id = _product AND warehouse_id = wh;

      UPDATE public.stock_movements sm
      SET
        entry_unit = coalesce(entry_u, 'حبة'),
        entry_quantity = coalesce(entry_q, qty),
        entry_factor = coalesce(entry_f, 1)
      WHERE sm.id = (
        SELECT id
        FROM public.stock_movements
        WHERE product_id = _product AND warehouse_id = wh AND kind = 'رصيد افتتاحي'
        ORDER BY created_at DESC
        LIMIT 1
      );

      IF v_shelf IS NOT NULL THEN
        INSERT INTO public.shelf_stock(product_id, warehouse_id, shelf, quantity)
        VALUES (_product, wh, v_shelf, qty)
        ON CONFLICT (product_id, warehouse_id, shelf)
        DO UPDATE SET quantity = excluded.quantity, updated_at = now();
      END IF;
    END IF;
  END LOOP;
END
$$;

REVOKE ALL ON FUNCTION public.save_product_opening_balances(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_product_opening_balances(uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

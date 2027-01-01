-- Guard public.save_product_offline against legacy/cached clients that send a
-- non-base unit (e.g. 'درزن') with an unconverted opening balance quantity (e.g. 4).
-- Also repair the two affected products:
--   - امشاط بلاستيك يد مدور (cd3142e8-9caf-4147-94f8-83ea12503cec): 4 درزن = 48 حبة, minus 1 sold (#619) = 47 حبة
--   - امشاط بلاستيك يد مربع (f02db2b6-0c78-4080-814c-ac16fca08549): 6 درزن = 72 حبة
--
-- Documented previous behavior of public.save_product_offline:
--   1) Wrote _product.unit verbatim into public.products.unit (e.g. 'درزن').
--   2) Passed _balances verbatim to public.set_initial_stocks(_id, _balances),
--      storing raw quantity 4 instead of 4 * 12 = 48 with entry_unit = NULL.
--
-- Fix:
--   - Whenever a product is saved with a multi-piece unit (factor > 1 in product_units),
--     normalize public.products.unit to 'حبة' (the single canonical base unit).
--   - For newly created products that include _balances WITHOUT explicit entry_unit/entry_factor
--     metadata, convert each balance by the unit's factor and persist entry_unit, entry_quantity,
--     entry_factor, and unit_balances on public.stock and public.stock_movements.
--   - Current clients that already convert opening balances and send unit='حبة' have factor = 1,
--     so they are NEVER double-multiplied.

CREATE OR REPLACE FUNCTION public.save_product_offline(
  _operation_id uuid,
  _id uuid,
  _product jsonb,
  _attributes jsonb,
  _balances jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  p public.products%ROWTYPE;
  v_is_new boolean := false;
  v_raw_unit text;
  v_entry_factor numeric := 1;
  v_saved_unit text;
  v_pack_cap numeric;
  v_item jsonb;
  v_wh uuid;
  v_raw_qty numeric;
  v_item_unit text;
  v_item_factor numeric;
  v_base_qty numeric;
  v_entry_qty numeric;
  v_converted_balances jsonb := '[]'::jsonb;
  v_computed_units jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM public.offline_operation_receipts WHERE operation_id = _operation_id) THEN
    RETURN _id;
  END IF;

  IF NOT public.employee_can(auth.uid(), 'pages', 'inventory')
     AND NOT public.employee_can(auth.uid(), 'pages', 'prices') THEN
    RAISE EXCEPTION 'غير مصرح بإدارة الأصناف';
  END IF;

  INSERT INTO public.offline_operation_receipts (operation_id, operation_kind, user_id)
  VALUES (_operation_id, 'save_product', auth.uid());

  SELECT * INTO p FROM jsonb_populate_record(null::public.products, _product);
  IF _id IS NULL THEN
    RAISE EXCEPTION 'معرف الصنف مطلوب';
  END IF;

  IF EXISTS (SELECT 1 FROM public.products WHERE id = _id) THEN
    IF NOT public.employee_can(auth.uid(), 'actions', 'inventory.edit')
       AND NOT public.employee_can(auth.uid(), 'actions', 'prices.update') THEN
      RAISE EXCEPTION 'غير مصرح بتعديل الصنف';
    END IF;
  ELSE
    IF NOT public.employee_can(auth.uid(), 'pages', 'inventory')
       OR NOT public.employee_can(auth.uid(), 'actions', 'inventory.create') THEN
      RAISE EXCEPTION 'غير مصرح بإضافة صنف';
    END IF;
    v_is_new := true;
    INSERT INTO public.products (id, name) VALUES (_id, p.name);
  END IF;

  v_raw_unit := nullif(btrim(coalesce(p.unit, '')), '');
  v_pack_cap := CASE WHEN _product ? 'pack_capacity' THEN coalesce(p.pack_capacity, 0) ELSE NULL END;

  -- Ensure default units exist before resolving the conversion factor.
  IF v_pack_cap IS NOT NULL THEN
    UPDATE public.products SET pack_capacity = v_pack_cap WHERE id = _id;
  END IF;
  PERFORM public.sync_default_product_units(_id);

  -- Resolve the factor of the unit sent in _product.unit (if supplied).
  IF _product ? 'unit' AND v_raw_unit IS NOT NULL AND v_raw_unit <> 'حبة' THEN
    SELECT pu.factor
    INTO v_entry_factor
    FROM public.product_units pu
    WHERE pu.product_id = _id AND pu.unit_name = v_raw_unit AND pu.factor > 0
    LIMIT 1;

    IF v_entry_factor IS NULL OR v_entry_factor <= 0 THEN
      v_entry_factor := CASE v_raw_unit
        WHEN 'نص شدة' THEN 5
        WHEN 'نص درزن' THEN 6
        WHEN 'شدة' THEN 10
        WHEN 'باكت صغير' THEN 10
        WHEN 'درزن' THEN 12
        WHEN 'كرتون' THEN GREATEST(coalesce(v_pack_cap, (SELECT pack_capacity FROM public.products WHERE id = _id), 1), 1)
        WHEN 'نص كرتون' THEN GREATEST(coalesce(v_pack_cap, (SELECT pack_capacity FROM public.products WHERE id = _id), 1) / 2.0, 1)
        ELSE 1
      END;
    END IF;
  END IF;

  -- Never store a multi-piece unit as the product's base unit.
  v_saved_unit := CASE
    WHEN _product ? 'unit' AND v_entry_factor > 1 THEN 'حبة'
    WHEN _product ? 'unit' THEN coalesce(v_raw_unit, 'حبة')
    ELSE NULL
  END;

  UPDATE public.products SET
    name = CASE WHEN _product ? 'name' THEN p.name ELSE name END,
    description = CASE WHEN _product ? 'description' THEN p.description ELSE description END,
    code = CASE WHEN _product ? 'code' THEN nullif(btrim(p.code), '') ELSE code END,
    model_no = CASE WHEN _product ? 'model_no' THEN p.model_no ELSE model_no END,
    barcode = CASE WHEN _product ? 'barcode' THEN nullif(btrim(p.barcode), '') ELSE barcode END,
    custom_barcode = CASE WHEN _product ? 'custom_barcode' THEN nullif(btrim(p.custom_barcode), '') ELSE custom_barcode END,
    category_id = CASE WHEN _product ? 'category_id' THEN p.category_id ELSE category_id END,
    warehouse_id = CASE WHEN _product ? 'warehouse_id' THEN p.warehouse_id ELSE warehouse_id END,
    shelf = CASE WHEN _product ? 'shelf' THEN p.shelf ELSE shelf END,
    unit = CASE WHEN _product ? 'unit' THEN v_saved_unit ELSE unit END,
    major_unit = CASE WHEN _product ? 'major_unit' THEN p.major_unit ELSE major_unit END,
    pack_capacity = CASE WHEN _product ? 'pack_capacity' THEN p.pack_capacity ELSE pack_capacity END,
    cost = CASE WHEN _product ? 'cost' THEN p.cost ELSE cost END,
    price = CASE WHEN _product ? 'price' THEN p.price ELSE price END,
    price_special = CASE WHEN _product ? 'price_special' THEN p.price_special ELSE price_special END,
    price_half = CASE WHEN _product ? 'price_half' THEN p.price_half ELSE price_half END,
    price_wholesale = CASE WHEN _product ? 'price_wholesale' THEN p.price_wholesale ELSE price_wholesale END,
    price_bulk = CASE WHEN _product ? 'price_bulk' THEN p.price_bulk ELSE price_bulk END,
    reorder_level = CASE WHEN _product ? 'reorder_level' THEN p.reorder_level ELSE reorder_level END,
    reorder_qty = CASE WHEN _product ? 'reorder_qty' THEN p.reorder_qty ELSE reorder_qty END,
    expiry_date = CASE WHEN _product ? 'expiry_date' THEN p.expiry_date ELSE expiry_date END,
    supplier = CASE WHEN _product ? 'supplier' THEN p.supplier ELSE supplier END,
    updated_at = now()
  WHERE id = _id;

  IF _attributes IS NOT NULL AND _attributes <> '{}'::jsonb THEN
    PERFORM public.save_product_attributes(_id, _attributes);
  END IF;

  IF _balances IS NOT NULL AND jsonb_typeof(_balances) = 'array' AND jsonb_array_length(_balances) > 0 THEN
    FOR v_item IN SELECT value FROM jsonb_array_elements(_balances) LOOP
      v_wh := (v_item->>'warehouse_id')::uuid;
      v_raw_qty := nullif(v_item->>'quantity', '')::numeric;

      IF v_item ? 'entry_unit' AND nullif(btrim(coalesce(v_item->>'entry_unit', '')), '') IS NOT NULL THEN
        -- Client explicitly supplied entry_unit metadata (already knows unit semantics).
        v_item_unit := btrim(v_item->>'entry_unit');
        v_item_factor := coalesce(nullif(v_item->>'entry_factor', '')::numeric, 1);
        v_base_qty := coalesce(v_raw_qty, round(coalesce(nullif(v_item->>'entry_quantity', '')::numeric, 0) * v_item_factor, 4));
        v_entry_qty := coalesce(nullif(v_item->>'entry_quantity', '')::numeric, round(v_base_qty / GREATEST(v_item_factor, 1), 4));
      ELSIF v_is_new AND v_entry_factor > 1 AND coalesce(v_raw_qty, 0) > 0 THEN
        -- Legacy/cached client sent unit='درزن' (factor > 1) and raw opening quantity (e.g. 4).
        v_item_unit := v_raw_unit;
        v_item_factor := v_entry_factor;
        v_entry_qty := v_raw_qty;
        v_base_qty := round(v_raw_qty * v_entry_factor, 4);
      ELSE
        -- Modern client already converted quantity to base units (products.unit = 'حبة').
        v_item_unit := 'حبة';
        v_item_factor := 1;
        v_entry_qty := coalesce(v_raw_qty, 0);
        v_base_qty := coalesce(v_raw_qty, 0);
      END IF;

      v_converted_balances := v_converted_balances || jsonb_build_array(
        jsonb_build_object(
          'warehouse_id', v_wh,
          'quantity', v_base_qty,
          'entry_unit', v_item_unit,
          'entry_quantity', v_entry_qty,
          'entry_factor', v_item_factor
        )
      );
    END LOOP;

    PERFORM public.set_initial_stocks(_id, v_converted_balances);

    -- Persist entry metadata on stock and opening stock_movements rows.
    FOR v_item IN SELECT value FROM jsonb_array_elements(v_converted_balances) LOOP
      v_wh := (v_item->>'warehouse_id')::uuid;
      v_base_qty := (v_item->>'quantity')::numeric;
      v_item_unit := v_item->>'entry_unit';
      v_entry_qty := (v_item->>'entry_quantity')::numeric;
      v_item_factor := (v_item->>'entry_factor')::numeric;

      IF coalesce(v_base_qty, 0) > 0 THEN
        SELECT coalesce(
          jsonb_agg(
            jsonb_build_object(
              'unit_name', pu.unit_name,
              'factor', pu.factor,
              'balance', round(v_base_qty / pu.factor, 4)
            )
            ORDER BY pu.sort_order, pu.unit_name
          ),
          '[]'::jsonb
        )
        INTO v_computed_units
        FROM public.product_units pu
        WHERE pu.product_id = _id AND pu.factor > 0;

        UPDATE public.stock
        SET
          entry_unit = v_item_unit,
          entry_quantity = v_entry_qty,
          entry_factor = v_item_factor,
          unit_balances = v_computed_units,
          updated_at = now()
        WHERE product_id = _id AND warehouse_id = v_wh;

        UPDATE public.stock_movements sm
        SET
          entry_unit = v_item_unit,
          entry_quantity = v_entry_qty,
          entry_factor = v_item_factor
        WHERE sm.id = (
          SELECT id
          FROM public.stock_movements
          WHERE product_id = _id AND warehouse_id = v_wh AND kind = 'count'
          ORDER BY created_at DESC
          LIMIT 1
        );
      END IF;
    END LOOP;
  END IF;

  RETURN _id;
END;
$function$;

-- Repair the two affected products inserted via legacy save_product_offline:
DO $$
DECLARE
  v_round_id uuid := 'cd3142e8-9caf-4147-94f8-83ea12503cec'; -- امشاط بلاستيك يد مدور
  v_square_id uuid := 'f02db2b6-0c78-4080-814c-ac16fca08549'; -- امشاط بلاستيك يد مربع
  v_wh uuid := '1d022273-42bb-4243-9e77-24b972d6a3db';
  v_units jsonb;
BEGIN
  -- 1) امشاط بلاستيك يد مدور: 4 درزن = 48 حبة, minus 1 حبة sold on invoice #619 = 47 حبة
  IF EXISTS (
    SELECT 1 FROM public.products WHERE id = v_round_id AND unit = 'درزن'
  ) THEN
    UPDATE public.products SET unit = 'حبة', updated_at = now() WHERE id = v_round_id;
    PERFORM public.sync_default_product_units(v_round_id);

    UPDATE public.stock_movements
    SET quantity = 48, entry_unit = 'درزن', entry_quantity = 4, entry_factor = 12
    WHERE id = '80fbd9c6-a77f-4d71-9124-360535a53bfd'
      AND product_id = v_round_id
      AND kind = 'count'
      AND quantity = 4;

    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'unit_name', pu.unit_name,
          'factor', pu.factor,
          'balance', round(47.0 / pu.factor, 4)
        )
        ORDER BY pu.sort_order, pu.unit_name
      ),
      '[]'::jsonb
    )
    INTO v_units
    FROM public.product_units pu
    WHERE pu.product_id = v_round_id AND pu.factor > 0;

    UPDATE public.stock
    SET
      quantity = 47,
      entry_unit = 'درزن',
      entry_quantity = 4,
      entry_factor = 12,
      unit_balances = v_units,
      updated_at = now()
    WHERE product_id = v_round_id AND warehouse_id = v_wh;
  END IF;

  -- 2) امشاط بلاستيك يد مربع: 6 درزن = 72 حبة (no sales yet)
  IF EXISTS (
    SELECT 1 FROM public.products WHERE id = v_square_id AND unit = 'درزن'
  ) THEN
    UPDATE public.products SET unit = 'حبة', updated_at = now() WHERE id = v_square_id;
    PERFORM public.sync_default_product_units(v_square_id);

    UPDATE public.stock_movements
    SET quantity = 72, entry_unit = 'درزن', entry_quantity = 6, entry_factor = 12
    WHERE id = 'b2caa39e-126b-4426-a087-fe39931057d6'
      AND product_id = v_square_id
      AND kind = 'count'
      AND quantity = 6;

    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'unit_name', pu.unit_name,
          'factor', pu.factor,
          'balance', round(72.0 / pu.factor, 4)
        )
        ORDER BY pu.sort_order, pu.unit_name
      ),
      '[]'::jsonb
    )
    INTO v_units
    FROM public.product_units pu
    WHERE pu.product_id = v_square_id AND pu.factor > 0;

    UPDATE public.stock
    SET
      quantity = 72,
      entry_unit = 'درزن',
      entry_quantity = 6,
      entry_factor = 12,
      unit_balances = v_units,
      updated_at = now()
    WHERE product_id = v_square_id AND warehouse_id = v_wh;
  END IF;
END $$;

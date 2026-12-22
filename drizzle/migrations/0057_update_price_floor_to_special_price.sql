DO $$
DECLARE
  function_definition text;
  base_definition text;
  base_price_anchor text;
  old_price_validation text;
  new_price_validation text;
BEGIN
  function_definition := pg_get_functiondef(
    'public.save_sale_draft(uuid,uuid,text,uuid,text,numeric,text,boolean,numeric,numeric,numeric,text,jsonb,date,boolean,text,text)'::regprocedure
  );

  old_price_validation := $old$
    IF price < coalesce((
      SELECT min(tier_price * coalesce((
        SELECT u.factor
        FROM public.product_units u
        WHERE u.product_id=p.id
          AND u.unit_name=nullif(item->>'unit_name','')
          AND u.factor > 0
        LIMIT 1
      ), 1))
      FROM public.products p
      CROSS JOIN LATERAL (VALUES
        (p.price),
        (p.price_special),
        (p.price_half),
        (p.price_wholesale),
        (p.price_bulk)
      ) AS tiers(tier_price)
      WHERE p.id=product_id AND tier_price > 0
    ), 0) THEN
      RAISE EXCEPTION 'سعر الصنف أقل من أقل سعر مسجل';
    END IF;
  $old$;

  new_price_validation := $new$
    IF price < coalesce((
      SELECT p.price_special * coalesce((
        SELECT u.factor
        FROM public.product_units u
        WHERE u.product_id=p.id
          AND u.unit_name=nullif(item->>'unit_name','')
          AND u.factor > 0
        LIMIT 1
      ), 1)
      FROM public.products p
      WHERE p.id=product_id AND p.price_special > 0
    ), 0) THEN
      RAISE EXCEPTION 'سعر الصنف أقل من سعر الخاص';
    END IF;
  $new$;

  IF strpos(function_definition, new_price_validation) > 0 THEN
    RETURN; -- already applied to the standalone implementation
  END IF;
  IF strpos(function_definition, old_price_validation) > 0 THEN
    EXECUTE replace(function_definition, old_price_validation, new_price_validation);
    RETURN;
  END IF;

  -- The imported database routes saves through the preserved base function.
  IF strpos(function_definition, 'invoice_id:=public.save_sale_draft_base(_id,_customer_id,_customer_name,_warehouse,_currency_code,_rate_to_yer,_payment_method,_affects_drawer,_paid_amount,_discount_yer,_tax_yer,_notes,_items);') = 0 THEN
    RAISE EXCEPTION 'Could not locate sale price validation in save_sale_draft';
  END IF;
  base_definition := pg_get_functiondef(
    'public.save_sale_draft_base(uuid,uuid,text,uuid,text,numeric,text,boolean,numeric,numeric,numeric,text,jsonb)'::regprocedure
  );
  IF strpos(base_definition, btrim(new_price_validation, chr(10))) > 0 THEN RETURN; END IF;
  base_price_anchor := $anchor$    IF NOT public.employee_can(auth.uid(), 'actions', 'sales.override_price') AND NOT EXISTS (
      SELECT 1 FROM public.products p WHERE p.id=product_id AND CASE tier WHEN 'price' THEN p.price WHEN 'price_special' THEN p.price_special WHEN 'price_half' THEN p.price_half WHEN 'price_wholesale' THEN p.price_wholesale ELSE p.price_bulk END = price
    ) THEN RAISE EXCEPTION 'لا تملك صلاحية تعديل سعر الصنف'; END IF;$anchor$;
  IF strpos(base_definition, base_price_anchor) = 0 THEN
    RAISE EXCEPTION 'Could not locate sale price authorization in save_sale_draft_base';
  END IF;
  EXECUTE replace(base_definition, base_price_anchor, btrim(new_price_validation, chr(10)) || chr(10) || base_price_anchor);
END $$;

DO $$
DECLARE
  function_definition text;
  old_price_validation text;
  new_price_validation text;
  old_paid_validation text;
BEGIN
  function_definition := pg_get_functiondef(
    'public.save_sale_draft(uuid,uuid,text,uuid,text,numeric,text,boolean,numeric,numeric,numeric,text,jsonb,date,boolean,text,text)'::regprocedure
  );
  old_price_validation := $old$
    IF NOT public.employee_can(auth.uid(), 'actions', 'sales.override_price') AND NOT EXISTS (
      SELECT 1 FROM public.products p WHERE p.id=product_id AND
        CASE tier
          WHEN 'price' THEN p.price
          WHEN 'price_special' THEN p.price_special
          WHEN 'price_half' THEN p.price_half
          WHEN 'price_wholesale' THEN p.price_wholesale
          ELSE p.price_bulk
        END = price
    ) THEN RAISE EXCEPTION 'لا تملك صلاحية تعديل سعر الصنف'; END IF;
$old$;
  new_price_validation := $new$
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
    IF NOT public.employee_can(auth.uid(), 'actions', 'sales.override_price') AND NOT EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id=product_id
        AND (CASE tier
          WHEN 'price' THEN p.price
          WHEN 'price_special' THEN p.price_special
          WHEN 'price_half' THEN p.price_half
          WHEN 'price_wholesale' THEN p.price_wholesale
          ELSE p.price_bulk
        END) * coalesce((
          SELECT u.factor
          FROM public.product_units u
          WHERE u.product_id=p.id
            AND u.unit_name=nullif(item->>'unit_name','')
            AND u.factor > 0
          LIMIT 1
        ), 1) = price
    ) THEN RAISE EXCEPTION 'لا تملك صلاحية تعديل سعر الصنف'; END IF;
$new$;
  old_paid_validation := $old$
  IF _paid_amount * _rate_to_yer > greatest(0, subtotal-coalesce(_discount_yer,0)+coalesce(_tax_yer,0)) THEN
    RAISE EXCEPTION 'المبلغ المدفوع أكبر من إجمالي الفاتورة';
  END IF;
$old$;

  IF position(old_price_validation IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate sale price validation in save_sale_draft';
  END IF;
  IF position(old_paid_validation IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate payment cap in save_sale_draft';
  END IF;
  function_definition := replace(function_definition, old_price_validation, new_price_validation);
  function_definition := replace(function_definition, old_paid_validation, '');
  EXECUTE function_definition;
END $$;

CREATE OR REPLACE FUNCTION public.trg_journal_sale()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  tot numeric;
  paid numeric;
  excess numeric;
  cost numeric;
BEGIN
  tot := coalesce(NEW.total_yer, 0);
  paid := greatest(
    0,
    coalesce(NEW.paid_amount, 0) * coalesce(NEW.exchange_rate_to_yer, 1)
  );
  excess := greatest(0, paid - tot);
  SELECT coalesce(
    sum((i.quantity + coalesce(i.bonus_qty, 0)) * public.journal_unit_cost(i.product_id, i.unit_name)),
    0
  )
  INTO cost
  FROM public.sales_items i
  WHERE i.invoice_id = NEW.id;

  PERFORM public.auto_journal(
    'sales',
    'sales_invoice',
    NEW.id,
    coalesce(NEW.display_number, NEW.number::text),
    coalesce(NEW.document_date, NEW.posted_at::date, current_date),
    'فاتورة بيع ' || coalesce(NEW.display_number, NEW.number::text) || coalesce(' - ' || NEW.customer_name, ''),
    jsonb_build_array(
      jsonb_build_object('code', '1000', 'dr', paid),
      jsonb_build_object('code', '1200', 'dr', greatest(0, tot - paid), 'party_type', 'customer', 'party_id', NEW.customer_id),
      jsonb_build_object('code', '4000', 'cr', tot),
      jsonb_build_object('code', '4100', 'cr', excess),
      jsonb_build_object('code', '5000', 'dr', cost),
      jsonb_build_object('code', '1300', 'cr', cost)
    )
  );
  RETURN NEW;
END
$function$;

-- Migration: Fix unit conversion across product unit triggers, save_sale_draft, post_sale,
-- and repair existing products entered in dozens via QuickProductEntryDialog.
-- Preserves exact 17-argument signature for public.save_sale_draft (no overloads).
-- Does NOT touch migrations 0040 or 0041.

BEGIN;

-- 1. Seed standard system units (idempotent)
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
ON CONFLICT (name) DO NOTHING;

-- 2. Restore missing product_units auto-sync triggers on products and product_units
CREATE OR REPLACE FUNCTION public.trg_sync_default_product_units()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.sync_default_product_units(NEW.id);
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION public.trg_sync_default_product_units() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS products_default_units ON public.products;
CREATE TRIGGER products_default_units
  AFTER INSERT OR UPDATE OF pack_capacity ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_default_product_units();

CREATE OR REPLACE FUNCTION public.trg_keep_default_product_units()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND EXISTS (SELECT 1 FROM public.products WHERE id = OLD.product_id) THEN
    PERFORM public.sync_default_product_units(OLD.product_id);
  END IF;
  RETURN NULL;
END
$$;
REVOKE EXECUTE ON FUNCTION public.trg_keep_default_product_units() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS product_units_keep_defaults ON public.product_units;
CREATE TRIGGER product_units_keep_defaults
  AFTER DELETE ON public.product_units
  FOR EACH STATEMENT EXECUTE FUNCTION public.trg_keep_default_product_units();

-- Backfill product_units for every existing product
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.products LOOP
    PERFORM public.sync_default_product_units(r.id);
  END LOOP;
END
$$;

-- 3. Replace save_sale_draft (exact existing 17-arg signature) so sales_items always persist
--    warehouse_id, unit_name, authoritative conversion_factor, bonus_qty, line_discount_yer,
--    line_tax_yer, note, and validate tier price / price_special floor scaled by conversion_factor.
CREATE OR REPLACE FUNCTION public.save_sale_draft(
  _id uuid,
  _customer_id uuid,
  _customer_name text,
  _warehouse uuid,
  _currency_code text,
  _rate_to_yer numeric,
  _payment_method text,
  _affects_drawer boolean,
  _paid_amount numeric,
  _discount_yer numeric,
  _tax_yer numeric,
  _notes text,
  _items jsonb,
  _document_date date DEFAULT NULL::date,
  _is_backdated boolean DEFAULT false,
  _backdate_reason text DEFAULT NULL::text,
  _manual_number text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
DECLARE
  invoice_id uuid;
  item jsonb;
  subtotal numeric := 0;
  invoice_status text;
  current_rate numeric;
  quantity numeric;
  price numeric;
  product_id uuid;
  tier text;
  line_wh uuid;
  line_unit text;
  line_bonus numeric;
  line_disc numeric;
  line_tax numeric;
  line_note text;
  line_total numeric;
  conv_factor numeric;
  doc_date date;
  dn text;
  is_drawer_cash boolean;
  net_total numeric;
BEGIN
  IF NOT public.employee_can(auth.uid(), 'pages', 'sales')
     OR NOT public.employee_can(auth.uid(), 'actions', 'sales.draft') THEN
    RAISE EXCEPTION 'غير مصرح بحفظ فواتير البيع';
  END IF;

  doc_date := coalesce(_document_date, current_date);
  IF doc_date > current_date THEN
    RAISE EXCEPTION 'لا يمكن تحديد تاريخ مستقبلي للفاتورة';
  END IF;

  IF _warehouse IS NULL OR _rate_to_yer IS NULL OR _rate_to_yer <= 0
     OR _paid_amount IS NULL OR _paid_amount < 0
     OR coalesce(_discount_yer, 0) < 0 OR coalesce(_tax_yer, 0) < 0
     OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'بيانات الفاتورة غير صالحة';
  END IF;

  SELECT rate_to_yer INTO current_rate
  FROM public.exchange_rates
  WHERE currency_code = _currency_code
  ORDER BY effective_at DESC, created_at DESC
  LIMIT 1;

  IF current_rate IS NULL OR current_rate <> _rate_to_yer THEN
    RAISE EXCEPTION 'تغير سعر الصرف؛ حدّث الفاتورة بالسعر الحالي';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = _warehouse) THEN
    RAISE EXCEPTION 'المستودع غير موجود';
  END IF;

  IF _customer_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.customers WHERE id = _customer_id AND active) THEN
    RAISE EXCEPTION 'العميل غير موجود أو غير نشط';
  END IF;

  IF _manual_number IS NOT NULL AND btrim(_manual_number) <> '' THEN
    dn := public.next_document_number('sales_invoice', doc_date, _manual_number);
  ELSE
    dn := NULL;
  END IF;

  IF _id IS NULL OR NOT EXISTS (SELECT 1 FROM public.sales_invoices WHERE id = _id) THEN
    INSERT INTO public.sales_invoices (
      id, customer_id, customer_name, warehouse_id, currency_code,
      exchange_rate_to_yer, payment_method, affects_drawer, paid_amount,
      discount_yer, tax_yer, notes, created_by, document_date,
      is_backdated, backdate_reason, display_number
    ) VALUES (
      coalesce(_id, gen_random_uuid()), _customer_id, nullif(btrim(_customer_name), ''),
      _warehouse, _currency_code, _rate_to_yer,
      coalesce(_payment_method, 'نقدي'), coalesce(_affects_drawer, true),
      _paid_amount, coalesce(_discount_yer, 0), coalesce(_tax_yer, 0),
      _notes, auth.uid(), doc_date,
      coalesce(_is_backdated, false) OR doc_date <> current_date,
      nullif(btrim(_backdate_reason), ''), dn
    )
    RETURNING id INTO invoice_id;
  ELSE
    SELECT status INTO invoice_status
    FROM public.sales_invoices
    WHERE id = _id AND created_by = auth.uid()
    FOR UPDATE;

    IF invoice_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'لا يمكن تعديل فاتورة غير مسودة';
    END IF;

    invoice_id := _id;
    UPDATE public.sales_invoices SET
      customer_id = _customer_id,
      customer_name = nullif(btrim(_customer_name), ''),
      warehouse_id = _warehouse,
      currency_code = _currency_code,
      exchange_rate_to_yer = _rate_to_yer,
      payment_method = coalesce(_payment_method, 'نقدي'),
      affects_drawer = coalesce(_affects_drawer, true),
      paid_amount = _paid_amount,
      discount_yer = coalesce(_discount_yer, 0),
      tax_yer = coalesce(_tax_yer, 0),
      notes = _notes,
      document_date = doc_date,
      is_backdated = coalesce(_is_backdated, false) OR doc_date <> current_date,
      backdate_reason = nullif(btrim(_backdate_reason), ''),
      display_number = coalesce(dn, display_number)
    WHERE id = invoice_id;

    DELETE FROM public.sales_items WHERE sales_items.invoice_id = invoice_id;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(_items) LOOP
    product_id := (item->>'product_id')::uuid;
    quantity := (item->>'quantity')::numeric;
    price := (item->>'unit_price_yer')::numeric;
    tier := coalesce(nullif(item->>'price_tier', ''), 'price');
    line_wh := coalesce(nullif(item->>'warehouse_id', '')::uuid, _warehouse);
    line_unit := coalesce(nullif(btrim(coalesce(item->>'unit_name', '')), ''), 'حبة');
    line_bonus := coalesce((item->>'bonus_qty')::numeric, 0);
    line_disc := coalesce((item->>'line_discount_yer')::numeric, 0);
    line_tax := coalesce((item->>'line_tax_yer')::numeric, 0);
    line_note := nullif(btrim(coalesce(item->>'note', '')), '');

    IF quantity IS NULL OR quantity <= 0
       OR price IS NULL OR price < 0
       OR line_bonus < 0 OR line_disc < 0 OR line_tax < 0
       OR tier NOT IN ('price', 'price_special', 'price_half', 'price_wholesale', 'price_bulk') THEN
      RAISE EXCEPTION 'بيانات صنف غير صالحة';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = product_id) THEN
      RAISE EXCEPTION 'الصنف غير موجود';
    END IF;

    SELECT coalesce(
      (
        SELECT u.factor
        FROM public.product_units u
        WHERE u.product_id = p.id
          AND u.unit_name = line_unit
          AND u.factor > 0
        LIMIT 1
      ),
      (
        SELECT su.factor
        FROM public.units su
        WHERE su.name = line_unit
          AND su.factor > 0
        LIMIT 1
      ),
      CASE line_unit
        WHEN 'حبة' THEN 1
        WHEN 'نص شدة' THEN 5
        WHEN 'نص درزن' THEN 6
        WHEN 'شدة' THEN 10
        WHEN 'باكت صغير' THEN 10
        WHEN 'درزن' THEN 12
        ELSE 1
      END
    )
    INTO conv_factor
    FROM public.products p
    WHERE p.id = product_id;

    conv_factor := coalesce(nullif(conv_factor, 0), 1);

    IF price + 0.0001 < coalesce((
      SELECT p.price_special * conv_factor
      FROM public.products p
      WHERE p.id = product_id AND p.price_special > 0
    ), 0) THEN
      RAISE EXCEPTION 'سعر الصنف أقل من سعر الخاص';
    END IF;

    IF NOT public.employee_can(auth.uid(), 'actions', 'sales.override_price')
       AND NOT EXISTS (
         SELECT 1 FROM public.products p
         WHERE p.id = product_id
           AND abs(
             CASE tier
               WHEN 'price' THEN p.price
               WHEN 'price_special' THEN p.price_special
               WHEN 'price_half' THEN p.price_half
               WHEN 'price_wholesale' THEN p.price_wholesale
               ELSE p.price_bulk
             END * conv_factor - price
           ) <= 0.01
       ) THEN
      RAISE EXCEPTION 'لا تملك صلاحية تعديل سعر الصنف';
    END IF;

    line_total := greatest(0, quantity * price - line_disc + line_tax);

    INSERT INTO public.sales_items (
      invoice_id, product_id, warehouse_id, quantity, unit_price_yer,
      price_tier, unit_name, conversion_factor, bonus_qty,
      line_discount_yer, line_tax_yer, note, total_yer
    ) VALUES (
      invoice_id, product_id, line_wh, quantity, price,
      tier, line_unit, conv_factor, line_bonus,
      line_disc, line_tax, line_note, line_total
    );

    subtotal := subtotal + line_total;
  END LOOP;

  net_total := greatest(0, subtotal - coalesce(_discount_yer, 0) + coalesce(_tax_yer, 0));
  is_drawer_cash := coalesce(_affects_drawer, false) AND (
    coalesce(_payment_method, '') = 'cash'
    OR position('نقدي' IN coalesce(_payment_method, '')) > 0
    OR coalesce(_payment_method, '') LIKE 'سعودي%'
  );

  IF NOT is_drawer_cash AND _paid_amount * _rate_to_yer > net_total THEN
    RAISE EXCEPTION 'المبلغ المدفوع أكبر من إجمالي الفاتورة';
  END IF;

  UPDATE public.sales_invoices
  SET subtotal_yer = subtotal, total_yer = net_total
  WHERE id = invoice_id;

  RETURN invoice_id;
END
$function$;

REVOKE ALL ON FUNCTION public.save_sale_draft(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_sale_draft(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text
) TO authenticated;

-- 4. Harden post_sale to resolve conversion_factor from product_units / units if missing
CREATE OR REPLACE FUNCTION public.post_sale(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  inv public.sales_invoices;
  line record;
  available numeric;
  due_yer numeric;
BEGIN
  IF NOT public.employee_can(auth.uid(), 'pages', 'sales')
     OR NOT public.employee_can(auth.uid(), 'actions', 'sales.post')
     OR NOT public.employee_can(auth.uid(), 'fields', 'quantity') THEN
    RAISE EXCEPTION 'غير مصرح بترحيل فاتورة البيع';
  END IF;

  SELECT * INTO inv FROM public.sales_invoices WHERE id = _id FOR UPDATE;
  IF inv.id IS NULL OR inv.status <> 'draft' THEN
    RAISE EXCEPTION 'الفاتورة غير موجودة أو ليست مسودة';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sales_items WHERE invoice_id = inv.id) THEN
    RAISE EXCEPTION 'الفاتورة فارغة';
  END IF;

  IF inv.affects_drawer AND EXISTS (
    SELECT 1 FROM public.daily_cash_closings
    WHERE business_date = current_date AND currency_code = inv.currency_code
  ) THEN
    RAISE EXCEPTION 'تم إقفال الصندوق لهذه العملة اليوم';
  END IF;

  FOR line IN
    SELECT
      si.product_id,
      coalesce(si.warehouse_id, inv.warehouse_id) AS wh_id,
      sum(
        (si.quantity + coalesce(si.bonus_qty, 0)) * coalesce(
          nullif(si.conversion_factor, 0),
          (
            SELECT u.factor
            FROM public.product_units u
            WHERE u.product_id = si.product_id
              AND u.unit_name = si.unit_name
              AND u.factor > 0
            LIMIT 1
          ),
          (
            SELECT su.factor
            FROM public.units su
            WHERE su.name = si.unit_name
              AND su.factor > 0
            LIMIT 1
          ),
          CASE si.unit_name
            WHEN 'حبة' THEN 1
            WHEN 'نص شدة' THEN 5
            WHEN 'نص درزن' THEN 6
            WHEN 'شدة' THEN 10
            WHEN 'باكت صغير' THEN 10
            WHEN 'درزن' THEN 12
            ELSE 1
          END
        )
      ) AS total_base_qty
    FROM public.sales_items si
    WHERE si.invoice_id = inv.id
    GROUP BY si.product_id, coalesce(si.warehouse_id, inv.warehouse_id)
    ORDER BY si.product_id
  LOOP
    SELECT quantity INTO available
    FROM public.stock
    WHERE product_id = line.product_id AND warehouse_id = line.wh_id
    FOR UPDATE;

    IF coalesce(available, 0) < line.total_base_qty THEN
      RAISE EXCEPTION 'الرصيد غير كافٍ للصنف %', line.product_id;
    END IF;

    UPDATE public.stock
    SET quantity = quantity - line.total_base_qty, updated_at = now()
    WHERE product_id = line.product_id AND warehouse_id = line.wh_id;

    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
    VALUES (line.product_id, line.wh_id, 'sale', -line.total_base_qty, auth.uid(), 'فاتورة بيع ' || inv.number);
  END LOOP;

  due_yer := greatest(0, inv.total_yer - inv.paid_amount * inv.exchange_rate_to_yer);
  IF inv.customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET balance_yer = balance_yer + due_yer, last_sale_at = now(), updated_at = now()
    WHERE id = inv.customer_id;
  END IF;

  -- payment allocation integrity v1
  IF inv.payment_method = 'mixed' AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations
    WHERE invoice_id = inv.id AND allocation_type = 'sales_payment'
  ) THEN
    RAISE EXCEPTION 'أكمل توزيع الدفعات قبل الترحيل';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_allocations
    WHERE invoice_id = inv.id AND allocation_type = 'sales_payment'
    GROUP BY invoice_id
    HAVING sum(amount) IS DISTINCT FROM inv.paid_amount
  ) THEN
    RAISE EXCEPTION 'مجموع الدفعات لا يطابق المبلغ المستلم';
  END IF;

  IF inv.paid_amount > 0 AND inv.affects_drawer AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations
    WHERE invoice_id = inv.id AND allocation_type = 'sales_payment'
  ) THEN
    INSERT INTO public.cash_transactions (
      source_type, source_id, currency_code, amount, rate_to_yer, payment_method, affects_drawer, created_by
    ) VALUES (
      'sale', inv.id, inv.currency_code, inv.paid_amount, inv.exchange_rate_to_yer,
      inv.payment_method, inv.affects_drawer, auth.uid()
    );
  END IF;

  UPDATE public.sales_invoices
  SET status = 'posted', posted_at = now()
  WHERE id = inv.id;

  PERFORM public.fn_generate_sales_journal(inv.id);
END
$function$;

-- 5. Repair the 2 corrupted products & invoice #609 (idempotent guards)
--    (a) شلك ابودبة صغير: entered 10 درزن = 120 حبة (0 sold)
UPDATE public.products
SET unit = 'حبة'
WHERE id = '50529c9e-b036-4176-b0b8-68d2e8ab451f' AND unit = 'درزن';

UPDATE public.stock s
SET
  quantity = 120,
  entry_unit = 'درزن',
  entry_quantity = 10,
  entry_factor = 12,
  unit_balances = (
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'unit_name', pu.unit_name,
          'factor', pu.factor,
          'balance', round(120::numeric / pu.factor, 4)
        )
        ORDER BY pu.sort_order, pu.unit_name
      ),
      '[]'::jsonb
    )
    FROM public.product_units pu
    WHERE pu.product_id = s.product_id AND pu.factor > 0
  ),
  updated_at = now()
WHERE s.product_id = '50529c9e-b036-4176-b0b8-68d2e8ab451f'
  AND s.warehouse_id = '1d022273-42bb-4243-9e77-24b972d6a3db'
  AND s.entry_unit IS NULL
  AND s.quantity = 10;

UPDATE public.stock_movements
SET
  kind = 'رصيد افتتاحي',
  quantity = 120,
  entry_unit = 'درزن',
  entry_quantity = 10,
  entry_factor = 12
WHERE id = 'bb3ad289-1b14-4cd9-821f-7a119756ed52'
  AND product_id = '50529c9e-b036-4176-b0b8-68d2e8ab451f'
  AND entry_unit IS NULL
  AND quantity = 10;

--    (b) شلك ابودبة كبير: entered 18 درزن = 216 حبة, sold 1 حبة in invoice #609 => 215 حبة remaining
UPDATE public.products
SET unit = 'حبة'
WHERE id = 'f3de043d-7aaa-4e69-accb-2d3f20715454' AND unit = 'درزن';

UPDATE public.stock s
SET
  quantity = 215,
  entry_unit = 'درزن',
  entry_quantity = 18,
  entry_factor = 12,
  unit_balances = (
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'unit_name', pu.unit_name,
          'factor', pu.factor,
          'balance', round(215::numeric / pu.factor, 4)
        )
        ORDER BY pu.sort_order, pu.unit_name
      ),
      '[]'::jsonb
    )
    FROM public.product_units pu
    WHERE pu.product_id = s.product_id AND pu.factor > 0
  ),
  updated_at = now()
WHERE s.product_id = 'f3de043d-7aaa-4e69-accb-2d3f20715454'
  AND s.warehouse_id = '1d022273-42bb-4243-9e77-24b972d6a3db'
  AND s.entry_unit IS NULL
  AND s.quantity = 17;

UPDATE public.stock_movements
SET
  kind = 'رصيد افتتاحي',
  quantity = 216,
  entry_unit = 'درزن',
  entry_quantity = 18,
  entry_factor = 12
WHERE id = '077ab2d2-714d-459d-85ad-cb007cd63187'
  AND product_id = 'f3de043d-7aaa-4e69-accb-2d3f20715454'
  AND entry_unit IS NULL
  AND quantity = 18;

UPDATE public.sales_items
SET
  unit_name = 'حبة',
  conversion_factor = 1,
  warehouse_id = '1d022273-42bb-4243-9e77-24b972d6a3db'
WHERE id = '23f0bde4-de74-4271-877b-1eb58473685e'
  AND product_id = 'f3de043d-7aaa-4e69-accb-2d3f20715454'
  AND conversion_factor IS NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';

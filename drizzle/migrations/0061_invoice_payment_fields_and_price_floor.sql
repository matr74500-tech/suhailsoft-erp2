-- Migration 0061: Dedicated invoice/payment metadata fields, save_sale_draft price_special floor
-- & line-detail persistence, and duplicate sales_returns trigger guard.
-- IMPORTANT: DRAFT ONLY — DO NOT APPLY TO LIVE DATABASE WITHOUT REVIEWING THE SAFE PLAN FIRST.
-- Does NOT modify 0040, 0041, or 20261219_sales_payment_compatibility.sql.

BEGIN;

-- 1. Dedicated nullable/defaulted columns (backward compatible)
ALTER TABLE public.sales_invoices
  ADD COLUMN IF NOT EXISTS reference_no text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sales_rep_id uuid REFERENCES public.sales_representatives(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sales_rep_name text,
  ADD COLUMN IF NOT EXISTS due_date date;

CREATE INDEX IF NOT EXISTS idx_sales_invoices_sales_rep_id
  ON public.sales_invoices (sales_rep_id);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_due_date
  ON public.sales_invoices (due_date)
  WHERE due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_invoices_reference_no
  ON public.sales_invoices (reference_no)
  WHERE reference_no <> '';

ALTER TABLE public.payment_allocations
  ADD COLUMN IF NOT EXISTS reference_no text;

ALTER TABLE public.vouchers
  ADD COLUMN IF NOT EXISTS reference_no text;

-- 2. Backfill legacy reference_no / due_date from notes when empty (safe & idempotent)
UPDATE public.sales_invoices
SET reference_no = btrim(substring(notes FROM 'مرجع:\s*([^·\n]+)'))
WHERE coalesce(reference_no, '') = ''
  AND notes ~ 'مرجع:\s*[^·\n]+';

UPDATE public.sales_invoices
SET due_date = (substring(notes FROM 'الاستحقاق:\s*(\d{4}-\d{2}-\d{2})'))::date
WHERE due_date IS NULL
  AND notes ~ 'الاستحقاق:\s*\d{4}-\d{2}-\d{2}';

-- 3. Replace save_sale_draft with a single unified signature (no duplicate overloads)
--    - Adds optional trailing DEFAULT NULL params: _reference_no, _sales_rep_id, _sales_rep_name, _due_date
--    - Enforces pack-scaled price_special floor ('سعر الصنف أقل من سعر الخاص')
--    - Persists sales_items line details (warehouse_id, unit_name, bonus_qty, line_discount_yer, line_tax_yer, note, conversion_factor)
--    - Preserves full compatibility with convert_companion_sales_document and positional 17-arg callers
DROP FUNCTION IF EXISTS public.save_sale_draft(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text
);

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
  _manual_number text DEFAULT NULL::text,
  _reference_no text DEFAULT NULL::text,
  _sales_rep_id uuid DEFAULT NULL::uuid,
  _sales_rep_name text DEFAULT NULL::text,
  _due_date date DEFAULT NULL::date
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
  conv_factor numeric;
  doc_date date;
  dn text;
  rep_name text;
  ref_no text;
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

  rep_name := nullif(btrim(coalesce(_sales_rep_name, '')), '');
  IF _sales_rep_id IS NOT NULL AND rep_name IS NULL THEN
    SELECT name INTO rep_name FROM public.sales_representatives WHERE id = _sales_rep_id;
  END IF;

  ref_no := coalesce(btrim(_reference_no), '');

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
      is_backdated, backdate_reason, display_number,
      reference_no, sales_rep_id, sales_rep_name, due_date
    ) VALUES (
      coalesce(_id, gen_random_uuid()), _customer_id, nullif(btrim(_customer_name), ''),
      _warehouse, _currency_code, _rate_to_yer,
      coalesce(_payment_method, 'نقدي'), coalesce(_affects_drawer, true),
      _paid_amount, coalesce(_discount_yer, 0), coalesce(_tax_yer, 0),
      _notes, auth.uid(), doc_date,
      coalesce(_is_backdated, false) OR doc_date <> current_date,
      nullif(btrim(_backdate_reason), ''), dn,
      ref_no, _sales_rep_id, rep_name, _due_date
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
      display_number = coalesce(dn, display_number),
      reference_no = ref_no,
      sales_rep_id = _sales_rep_id,
      sales_rep_name = rep_name,
      due_date = _due_date
    WHERE id = invoice_id;

    DELETE FROM public.sales_items WHERE sales_items.invoice_id = invoice_id;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(_items) LOOP
    product_id := (item->>'product_id')::uuid;
    quantity := (item->>'quantity')::numeric;
    price := (item->>'unit_price_yer')::numeric;
    tier := coalesce(nullif(item->>'price_tier', ''), 'price');
    line_wh := coalesce(nullif(item->>'warehouse_id', '')::uuid, _warehouse);
    line_unit := nullif(btrim(coalesce(item->>'unit_name', '')), '');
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

    SELECT coalesce((
      SELECT u.factor
      FROM public.product_units u
      WHERE u.product_id = p.id
        AND u.unit_name = line_unit
        AND u.factor > 0
      LIMIT 1
    ), 1)
    INTO conv_factor
    FROM public.products p
    WHERE p.id = product_id;

    conv_factor := coalesce(conv_factor, 1);

    -- Enforce pack-scaled special price floor (matches tests/sql/sales-special-price-floor.sql)
    IF price < coalesce((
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
           AND CASE tier
                 WHEN 'price' THEN p.price
                 WHEN 'price_special' THEN p.price_special
                 WHEN 'price_half' THEN p.price_half
                 WHEN 'price_wholesale' THEN p.price_wholesale
                 ELSE p.price_bulk
               END * conv_factor = price
       ) THEN
      RAISE EXCEPTION 'لا تملك صلاحية تعديل سعر الصنف';
    END IF;

    INSERT INTO public.sales_items (
      invoice_id, product_id, warehouse_id, quantity, unit_price_yer,
      price_tier, unit_name, conversion_factor, bonus_qty,
      line_discount_yer, line_tax_yer, note, total_yer
    ) VALUES (
      invoice_id, product_id, line_wh, quantity, price,
      tier, line_unit, conv_factor, line_bonus,
      line_disc, line_tax, line_note,
      greatest(0, quantity * price - line_disc + line_tax)
    );

    subtotal := subtotal + greatest(0, quantity * price - line_disc + line_tax);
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
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text, text, uuid, text, date
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_sale_draft(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text, text, uuid, text, date
) TO authenticated;

-- 4. Update save_sale_draft_offline to forward optional metadata cleanly (single signature)
DROP FUNCTION IF EXISTS public.save_sale_draft_offline(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text
);

CREATE OR REPLACE FUNCTION public.save_sale_draft_offline(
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
  _manual_number text DEFAULT NULL::text,
  _reference_no text DEFAULT NULL::text,
  _sales_rep_id uuid DEFAULT NULL::uuid,
  _sales_rep_name text DEFAULT NULL::text,
  _due_date date DEFAULT NULL::date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN public.save_sale_draft(
    _id, _customer_id, _customer_name, _warehouse, _currency_code, _rate_to_yer,
    _payment_method, _affects_drawer, _paid_amount, _discount_yer, _tax_yer,
    _notes, _items, _document_date, _is_backdated, _backdate_reason, _manual_number,
    _reference_no, _sales_rep_id, _sales_rep_name, _due_date
  );
END
$function$;

REVOKE ALL ON FUNCTION public.save_sale_draft_offline(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text, text, uuid, text, date
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_sale_draft_offline(
  uuid, uuid, text, uuid, text, numeric, text, boolean, numeric, numeric, numeric, text, jsonb, date, boolean, text, text, text, uuid, text, date
) TO authenticated;

-- 5. Update post_sale_with_payments to persist optional reference_no per payment allocation
CREATE OR REPLACE FUNCTION public.post_sale_with_payments(
  _id uuid,
  _payments jsonb,
  _operation_id uuid DEFAULT NULL::uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  inv public.sales_invoices;
  p jsonb;
  amt numeric;
  pm text;
  wid uuid;
  ref_no text;
  collected numeric := 0;
  drawer boolean := false;
  is_drawer_payment boolean;
BEGIN
  IF _operation_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.offline_operation_receipts WHERE operation_id = _operation_id
  ) THEN
    RETURN;
  END IF;

  SELECT * INTO inv FROM public.sales_invoices WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الفاتورة غير موجودة'; END IF;
  IF inv.status = 'posted' THEN RETURN; END IF;
  IF inv.status <> 'draft' THEN RAISE EXCEPTION 'الفاتورة ليست مسودة'; END IF;
  IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR jsonb_array_length(_payments) = 0 THEN
    RAISE EXCEPTION 'تحقق من المدفوعات';
  END IF;

  DELETE FROM public.payment_allocations WHERE invoice_id = _id AND allocation_type = 'sales_payment';

  FOR p IN SELECT value FROM jsonb_array_elements(_payments) LOOP
    amt := round((p->>'amount')::numeric, 4);
    pm := nullif(btrim(coalesce(p->>'payment_method', p->>'method', '')), '');
    wid := nullif(p->>'wallet_id', '')::uuid;
    ref_no := nullif(btrim(coalesce(p->>'reference_no', '')), '');

    IF amt IS NULL OR NOT (amt > 0 AND amt < 'Infinity'::numeric)
       OR pm IS NULL OR pm IN ('mixed', 'credit', 'آجل') THEN
      RAISE EXCEPTION 'تحقق من المدفوعات';
    END IF;

    is_drawer_payment := pm = 'cash' OR position('نقدي' IN pm) > 0 OR pm LIKE 'سعودي%';
    IF is_drawer_payment THEN
      IF wid IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن ربط الدفع النقدي بمحفظة'; END IF;
      drawer := true;
    ELSIF wid IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.wallets_ WHERE id = wid AND name = pm AND is_active) THEN
        RAISE EXCEPTION 'المحفظة غير متاحة لطريقة الدفع';
      END IF;
    ELSE
      SELECT id INTO wid FROM public.wallets_ WHERE name = pm AND is_active LIMIT 1;
      IF wid IS NULL AND EXISTS (SELECT 1 FROM public.wallets_ WHERE name = pm) THEN
        RAISE EXCEPTION 'المحفظة غير نشطة';
      END IF;
    END IF;

    collected := collected + amt;
    INSERT INTO public.payment_allocations(
      voucher_id, invoice_id, amount, payment_method, wallet_id, allocation_type, reference_no
    ) VALUES (
      NULL, _id, amt, pm, wid, 'sales_payment', ref_no
    );
  END LOOP;

  IF collected <> inv.paid_amount THEN
    RAISE EXCEPTION 'مجموع الدفعات لا يطابق المبلغ المستلم';
  END IF;

  UPDATE public.sales_invoices SET affects_drawer = drawer WHERE id = _id;
  PERFORM public.post_sale_offline(_id, coalesce(_operation_id, gen_random_uuid()));

  IF NOT EXISTS (SELECT 1 FROM public.sales_invoices WHERE id = _id AND status = 'posted') THEN
    RAISE EXCEPTION 'لم يتم ترحيل الفاتورة';
  END IF;

  DELETE FROM public.cash_transactions WHERE source_type = 'sale' AND source_id = _id;
  INSERT INTO public.cash_transactions(
    source_type, source_id, currency_code, amount, rate_to_yer, payment_method, affects_drawer, created_by
  )
  SELECT
    'sale', _id, inv.currency_code, sum(pa.amount), inv.exchange_rate_to_yer, pa.payment_method,
    (pa.payment_method = 'cash' OR position('نقدي' IN coalesce(pa.payment_method, '')) > 0 OR pa.payment_method LIKE 'سعودي%'),
    auth.uid()
  FROM public.payment_allocations pa
  WHERE pa.invoice_id = _id AND pa.allocation_type = 'sales_payment'
  GROUP BY pa.payment_method;

  IF _operation_id IS NOT NULL THEN
    INSERT INTO public.offline_operation_receipts(operation_id, operation_kind, user_id)
    VALUES (_operation_id, 'post_sale_with_payments', auth.uid())
    ON CONFLICT (operation_id) DO NOTHING;
  END IF;
END
$function$;

-- 6. Guard duplicate legacy general_ledger trigger on sales_returns (prevents firing on draft insert AND update)
CREATE OR REPLACE FUNCTION public.on_return_posted()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_ref uuid;
BEGIN
  IF NEW.status IS DISTINCT FROM 'posted'
     OR (TG_OP = 'UPDATE' AND OLD.status = 'posted') THEN
    RETURN NEW;
  END IF;
  BEGIN
    v_ref := NEW.id::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_ref := gen_random_uuid();
  END;
  PERFORM public.create_accounting_entry(
    'return_revenue',
    'sales_returns',
    v_ref,
    'مرتجع مبيعات رقم ' || coalesce(NEW.number::text, NEW.id::text),
    coalesce(NEW.currency_code, 'YER'),
    coalesce(NEW.exchange_rate_to_yer, 1),
    coalesce(NEW.total_yer, 0)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'accounting failed for return %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_return_posted ON public.sales_returns;
DROP TRIGGER IF EXISTS trg_on_return_posted ON public.sales_returns;
CREATE TRIGGER trg_return_posted
  AFTER INSERT OR UPDATE OF status ON public.sales_returns
  FOR EACH ROW EXECUTE FUNCTION public.on_return_posted();

COMMIT;

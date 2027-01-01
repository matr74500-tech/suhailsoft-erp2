-- Migration: Commercial Audit Hardening
-- Covers items #2, #3, #4, #6, #7, #8 from the full commercial readiness audit.
-- Does NOT modify zero-cost products (item #10) or touch migrations 0040/0041.
-- Zero overloaded functions added.
--
-- ===== DOCUMENTATION OF EXISTING OBJECTS BEFORE CHANGE =====
-- 1. sales_returns triggers before this migration:
--    - trg_return_posted        [AFTER INSERT] -> public.on_return_posted()
--        (legacy general_ledger trigger; fired on draft INSERT with no status guard!)
--    - trg_on_return_posted     [AFTER UPDATE] -> public.on_return_posted()
--        (legacy general_ledger trigger; fired on every UPDATE with no status guard!)
--    - trg_sales_return_journal [AFTER UPDATE] -> public.trg_sales_return_journal()
--        (official journal_entries trigger: IF NEW.status='posted' AND OLD.status IS DISTINCT FROM 'posted'
--         THEN PERFORM public.fn_generate_return_journal(NEW.id); END IF)
--    Action: DROP trg_return_posted and trg_on_return_posted; KEEP trg_sales_return_journal.
--
-- 2. fn_generate_expense_journal(p_expense_id uuid) before this migration:
--    Always credited public.fn_mapped_account('cash') regardless of payment_method.
--    Action: Add general_expenses.payment_method column, persist it in record_general_expense
--    before the AFTER INSERT trigger runs, set cash_transactions.affects_drawer accurately,
--    and resolve credit account by wallet -> cash -> bank -> cash fallback.
--
-- 3. save_product_offline(_operation_id, _id, _product, _attributes, _balances) before this migration:
--    Omitted custom_barcode in the UPDATE SET list, silently dropping custom barcodes.
--    Action: Persist custom_barcode (normalizing empty/whitespace to NULL to protect
--    UNIQUE INDEX products_custom_barcode_key).
--
-- 4. fn_post_journal(...) before this migration:
--    Never populated journal_entries.entry_number (left NULL on all posted entries).
--    Action: Generate concurrency-safe sequential entry_number per fiscal year (JE-<FY_CODE>-00001)
--    under pg_advisory_xact_lock and backfill NULL entry_numbers on existing entries.
--
-- 5. post_sale(_id uuid) and post_voucher(_id uuid) before this migration:
--    Checked daily_cash_closings using business_date = current_date instead of document_date.
--    Action: Check coalesce(document_date, current_date).
--
-- 6. Stale draft sales_invoices before this migration:
--    #604 (2e7e2cb4-...), #605 (159d0b17-...), #606 (0919dc9a-...), #607 (181bf0b5-...)
--    all had NULL unit_name / conversion_factor / warehouse_id in sales_items.
--    Action: Delete those 4 draft invoices and their sales_items (guarded by status = 'draft').
-- ============================================================

BEGIN;

-- Item #2: Expense payment_method & dynamic credit account in fn_generate_expense_journal
ALTER TABLE public.general_expenses
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'نقدي';

CREATE OR REPLACE FUNCTION public.fn_generate_expense_journal(p_expense_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  e public.general_expenses;
  v_amt numeric;
  v_method text;
  v_credit_acc uuid;
  v_is_cash boolean;
BEGIN
  SELECT * INTO e FROM public.general_expenses WHERE id = p_expense_id;
  IF e.id IS NULL THEN
    RAISE EXCEPTION 'المصروف غير موجود';
  END IF;

  v_amt := round(coalesce(e.amount, 0) * coalesce(e.rate_to_yer, 1), 4);
  v_method := nullif(btrim(coalesce(e.payment_method, '')), '');

  IF v_method IS NULL AND e.cash_transaction_id IS NOT NULL THEN
    SELECT nullif(btrim(coalesce(ct.payment_method, '')), '')
      INTO v_method
    FROM public.cash_transactions ct
    WHERE ct.id = e.cash_transaction_id;
  END IF;

  IF v_method IS NOT NULL THEN
    -- Priority 1: Active wallet matched by name with a configured GL account
    SELECT w.account_id INTO v_credit_acc
    FROM public.wallets_ w
    WHERE w.is_active
      AND w.name = v_method
      AND w.account_id IS NOT NULL
    LIMIT 1;
  END IF;

  IF v_credit_acc IS NULL THEN
    v_is_cash := v_method IS NULL
      OR lower(v_method) = 'cash'
      OR position('نقد' IN v_method) > 0
      OR v_method LIKE 'سعودي%';

    IF v_is_cash THEN
      v_credit_acc := public.fn_mapped_account('cash');
    ELSE
      -- Non-cash methods (bank / transfer / card / cheque / unlisted wallet)
      v_credit_acc := coalesce(
        public.fn_mapped_account('bank'),
        public.fn_mapped_account('cash')
      );
    END IF;
  END IF;

  RETURN public.fn_post_journal(
    'expense',
    'general_expense',
    e.id,
    e.number::text,
    coalesce(e.description, 'مصروف'),
    coalesce(e.expense_date, current_date),
    jsonb_build_array(
      jsonb_build_object(
        'account_id', coalesce(e.account_id, public.fn_mapped_account('general_expense')),
        'debit', v_amt,
        'credit', 0
      ),
      jsonb_build_object(
        'account_id', v_credit_acc,
        'debit', 0,
        'credit', v_amt
      )
    )
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.record_general_expense(
  _expense_type text,
  _category text,
  _description text,
  _amount numeric,
  _currency_code text,
  _rate_to_yer numeric,
  _expense_date date,
  _payment_method text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  expense_id uuid;
  tx_id uuid;
  v_method text;
  v_affects_drawer boolean;
BEGIN
  IF NOT public.employee_can(auth.uid(), 'pages', 'expenses')
     OR NOT public.employee_can(auth.uid(), 'actions', 'expenses.manage') THEN
    RAISE EXCEPTION 'غير مصرح بتسجيل المصروفات';
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'المبلغ غير صالح';
  END IF;
  IF _rate_to_yer IS NULL OR _rate_to_yer <= 0 THEN
    RAISE EXCEPTION 'سعر الصرف غير صالح';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.currencies WHERE code = _currency_code AND active) THEN
    RAISE EXCEPTION 'العملة غير موجودة أو غير نشطة';
  END IF;
  IF _expense_type NOT IN ('daily', 'monthly', 'recurring', 'operational') THEN
    RAISE EXCEPTION 'نوع مصروف غير صالح';
  END IF;

  v_method := coalesce(nullif(btrim(_payment_method), ''), 'نقدي');
  v_affects_drawer := lower(v_method) = 'cash'
    OR position('نقد' IN v_method) > 0
    OR v_method LIKE 'سعودي%';

  -- Store payment_method on insert so AFTER INSERT trigger trg_expense_journal sees it immediately
  INSERT INTO public.general_expenses (
    expense_type, category, description, amount, currency_code,
    rate_to_yer, expense_date, payment_method, created_by
  ) VALUES (
    _expense_type, _category, _description, _amount, _currency_code,
    _rate_to_yer, coalesce(_expense_date, current_date), v_method, auth.uid()
  )
  RETURNING id INTO expense_id;

  INSERT INTO public.cash_transactions (
    source_type, source_id, currency_code, amount, rate_to_yer,
    payment_method, affects_drawer, created_by
  ) VALUES (
    'expense', expense_id, _currency_code, -_amount, _rate_to_yer,
    v_method, v_affects_drawer, auth.uid()
  )
  RETURNING id INTO tx_id;

  UPDATE public.general_expenses SET cash_transaction_id = tx_id WHERE id = expense_id;
  RETURN expense_id;
END
$function$;

-- Item #3: Persist custom_barcode (and normalize blank string to NULL) in save_product_offline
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
    INSERT INTO public.products (id, name) VALUES (_id, p.name);
  END IF;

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
    unit = CASE WHEN _product ? 'unit' THEN p.unit ELSE unit END,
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
  IF _balances IS NOT NULL AND jsonb_array_length(_balances) > 0 THEN
    PERFORM public.set_initial_stocks(_id, _balances);
  END IF;
  RETURN _id;
END
$function$;

-- Item #4: Drop redundant/legacy general_ledger triggers on sales_returns;
-- keep official trg_sales_return_journal only.
DROP TRIGGER IF EXISTS trg_return_posted ON public.sales_returns;
DROP TRIGGER IF EXISTS trg_on_return_posted ON public.sales_returns;

-- Item #6: Auto-generate sequential entry_number per fiscal year in fn_post_journal
CREATE OR REPLACE FUNCTION public.fn_post_journal(
  p_entry_type text,
  p_source_type text,
  p_source_id uuid,
  p_source_number text,
  p_description text,
  p_entry_date date,
  p_lines jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_key text := p_entry_type || ':' || p_source_type || ':' || p_source_id::text;
  v_entry uuid;
  v_fy uuid;
  v_fy_code text;
  v_fp uuid;
  v_next_seq bigint;
  v_entry_number text;
  l jsonb;
  n int := 0;
  v_d numeric;
  v_c numeric;
BEGIN
  SELECT id INTO v_entry FROM public.journal_entries WHERE idempotency_key = v_key;
  IF FOUND THEN RETURN v_entry; END IF;

  SELECT count(*) INTO n
  FROM jsonb_array_elements(p_lines) e
  WHERE coalesce((e->>'debit')::numeric, 0) <> 0
     OR coalesce((e->>'credit')::numeric, 0) <> 0;
  IF n < 2 THEN RETURN NULL; END IF;

  PERFORM public.ensure_fiscal_period(p_entry_date);

  SELECT fy.id, fy.code, fp.id INTO v_fy, v_fy_code, v_fp
  FROM public.fiscal_years fy
  JOIN public.fiscal_periods fp ON fp.fiscal_year_id = fy.id
  WHERE fy.status = 'open'
    AND fp.status = 'open'
    AND p_entry_date BETWEEN fp.start_date AND fp.end_date
  LIMIT 1;

  IF v_fp IS NULL THEN
    RAISE EXCEPTION 'لا توجد فترة مالية مفتوحة بتاريخ %', p_entry_date;
  END IF;

  -- Serialize entry numbering per fiscal year to respect UNIQUE (fiscal_year_id, entry_number)
  PERFORM pg_advisory_xact_lock(hashtext('journal_entry_number:' || v_fy::text));

  SELECT coalesce(
    max(nullif(regexp_replace(je.entry_number, '^.*-(\d+)$', '\1'), je.entry_number)::bigint),
    0
  ) + 1
  INTO v_next_seq
  FROM public.journal_entries je
  WHERE je.fiscal_year_id = v_fy
    AND je.entry_number ~ '-\d+$';

  v_entry_number := 'JE-' || coalesce(nullif(btrim(v_fy_code), ''), to_char(p_entry_date, 'YYYY'))
    || '-' || lpad(v_next_seq::text, 5, '0');

  INSERT INTO public.journal_entries (
    fiscal_year_id, fiscal_period_id, entry_number, entry_date, entry_type,
    source_type, source_id, source_number, description, status, currency_code, exchange_rate,
    total_debit_base, total_credit_base, total_debit_foreign, total_credit_foreign,
    idempotency_key, created_by
  )
  VALUES (
    v_fy, v_fp, v_entry_number, p_entry_date, p_entry_type,
    p_source_type, p_source_id, p_source_number, p_description, 'draft', 'YER', 1,
    0, 0, 0, 0, v_key, auth.uid()
  )
  RETURNING id INTO v_entry;

  n := 0;
  FOR l IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_d := coalesce((l->>'debit')::numeric, 0);
    v_c := coalesce((l->>'credit')::numeric, 0);
    CONTINUE WHEN v_d = 0 AND v_c = 0;
    n := n + 1;
    INSERT INTO public.journal_lines (
      journal_entry_id, line_no, account_id, description, party_type, party_id,
      currency_code, exchange_rate, debit_foreign, credit_foreign, debit_base, credit_base
    )
    VALUES (
      v_entry, n, (l->>'account_id')::uuid, l->>'description',
      nullif(l->>'party_type', ''), nullif(l->>'party_id', '')::uuid,
      'YER', 1, v_d, v_c, v_d, v_c
    );
  END LOOP;

  UPDATE public.journal_entries SET status = 'posted', posted_by = auth.uid() WHERE id = v_entry;
  RETURN v_entry;
END;
$function$;

-- Backfill entry_number on existing journal_entries where NULL
DO $$
DECLARE
  r record;
  v_seq bigint;
BEGIN
  FOR r IN
    SELECT DISTINCT je.fiscal_year_id, fy.code AS fy_code
    FROM public.journal_entries je
    JOIN public.fiscal_years fy ON fy.id = je.fiscal_year_id
    WHERE je.entry_number IS NULL
  LOOP
    SELECT coalesce(
      max(nullif(regexp_replace(je2.entry_number, '^.*-(\d+)$', '\1'), je2.entry_number)::bigint),
      0
    )
    INTO v_seq
    FROM public.journal_entries je2
    WHERE je2.fiscal_year_id = r.fiscal_year_id
      AND je2.entry_number ~ '-\d+$';

    UPDATE public.journal_entries target
    SET entry_number = sub.new_num
    FROM (
      SELECT je3.id,
             'JE-' || r.fy_code || '-' || lpad((v_seq + row_number() OVER (ORDER BY je3.created_at, je3.id))::text, 5, '0') AS new_num
      FROM public.journal_entries je3
      WHERE je3.fiscal_year_id = r.fiscal_year_id
        AND je3.entry_number IS NULL
    ) sub
    WHERE target.id = sub.id;
  END LOOP;
END
$$;

-- Item #7: Check daily_cash_closings against coalesce(document_date, current_date) in post_sale and post_voucher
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
    WHERE business_date = coalesce(inv.document_date, current_date)
      AND currency_code = inv.currency_code
  ) THEN
    RAISE EXCEPTION 'تم إقفال الصندوق لهذه العملة في تاريخ الفاتورة';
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

CREATE OR REPLACE FUNCTION public.post_voucher(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  voucher_row public.vouchers;
BEGIN
  IF NOT public.employee_can(auth.uid(), 'pages', 'cash')
     OR NOT public.employee_can(auth.uid(), 'actions', 'cash.manage') THEN
    RAISE EXCEPTION 'غير مصرح بترحيل السند';
  END IF;

  SELECT * INTO voucher_row FROM public.vouchers WHERE id = _id FOR UPDATE;
  IF voucher_row.id IS NULL OR voucher_row.status <> 'draft' THEN
    RAISE EXCEPTION 'السند غير موجود أو ليس مسودة';
  END IF;

  IF voucher_row.affects_drawer AND EXISTS (
    SELECT 1 FROM public.daily_cash_closings
    WHERE business_date = coalesce(voucher_row.document_date, current_date)
      AND currency_code = voucher_row.currency_code
  ) THEN
    RAISE EXCEPTION 'تم إقفال الصندوق لهذه العملة في تاريخ السند';
  END IF;

  IF voucher_row.affects_drawer THEN
    INSERT INTO public.cash_transactions (
      source_type, source_id, currency_code, amount, rate_to_yer, payment_method, affects_drawer, created_by
    ) VALUES (
      'voucher', voucher_row.id, voucher_row.currency_code,
      CASE voucher_row.kind WHEN 'receipt' THEN voucher_row.amount ELSE -voucher_row.amount END,
      voucher_row.exchange_rate_to_yer, voucher_row.payment_method, true, auth.uid()
    );
  END IF;

  IF voucher_row.customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET balance_yer = balance_yer + CASE voucher_row.kind
          WHEN 'receipt' THEN -voucher_row.amount * voucher_row.exchange_rate_to_yer
          ELSE voucher_row.amount * voucher_row.exchange_rate_to_yer
        END,
        updated_at = now()
    WHERE id = voucher_row.customer_id;
  END IF;

  UPDATE public.vouchers SET status = 'posted', posted_at = now() WHERE id = voucher_row.id;
END
$function$;

-- Item #8: Remove the 4 stale old draft sales invoices (#604, #605, #606, #607) with NULL line unit/factor/warehouse
DELETE FROM public.sales_items
WHERE invoice_id IN (
  '2e7e2cb4-4991-4d9d-8901-9445b07e2bd7',
  '159d0b17-eb57-44a1-897a-8f8ae84987b7',
  '0919dc9a-71bc-4a48-ade1-cfb3220e5bcb',
  '181bf0b5-f179-4d6a-b7a4-fe095deab722'
)
AND EXISTS (
  SELECT 1 FROM public.sales_invoices si
  WHERE si.id = sales_items.invoice_id AND si.status = 'draft'
);

DELETE FROM public.sales_invoices
WHERE id IN (
  '2e7e2cb4-4991-4d9d-8901-9445b07e2bd7',
  '159d0b17-eb57-44a1-897a-8f8ae84987b7',
  '0919dc9a-71bc-4a48-ade1-cfb3220e5bcb',
  '181bf0b5-f179-4d6a-b7a4-fe095deab722'
)
AND status = 'draft';

COMMIT;

NOTIFY pgrst, 'reload schema';

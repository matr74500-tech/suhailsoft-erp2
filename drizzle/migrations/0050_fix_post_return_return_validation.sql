-- Never replace a customized approval/payment implementation without comparing it first.
DO $guard$
DECLARE body text := (SELECT prosrc FROM pg_proc WHERE oid='public.post_return(uuid,uuid,uuid,text,uuid,text,numeric,text,text,text,jsonb)'::regprocedure);
BEGIN
  IF md5(body) NOT IN ('a3c04cc707b3ea8f89f48e490e584689','77f3778d24aeb1f1dcd300b68c7ce6b4') THEN
    RAISE EXCEPTION 'Review deployed post_return before applying 0050';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.post_return(
  _operation_id uuid, _invoice_id uuid, _customer_id uuid, _customer_name text,
  _warehouse uuid, _currency_code text, _rate_to_yer numeric, _refund_kind text,
  _payment_method text, _notes text, _items jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  src public.sales_items; base_qty numeric; line_id uuid; matches int;
  line jsonb; v_total numeric := 0; v_affects boolean; sr_id uuid; sup record;
  v_return_id uuid; v_product uuid; v_qty numeric; v_price numeric;
  v_condition text; v_disposition text; v_returned numeric;
BEGIN

  IF NOT public.employee_can(auth.uid(),'pages','returns')
    OR NOT public.employee_can(auth.uid(),'actions','returns.manage')
    OR NOT public.employee_can(auth.uid(),'fields','quantity') THEN
    RAISE EXCEPTION 'غير مصرح باعتماد المرتجعات';
  END IF;
  IF _operation_id IS NULL OR _items IS NULL OR _refund_kind IS NULL OR _warehouse IS NULL OR _rate_to_yer IS NULL OR _rate_to_yer <= 0
    OR _refund_kind NOT IN ('cash','credit')
    OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'بيانات المرتجع غير صالحة';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_operation_id::text,0));
  SELECT id INTO v_return_id FROM public.sales_returns WHERE operation_id=_operation_id AND created_by=auth.uid();
  IF FOUND THEN RETURN v_return_id; END IF;
  IF _invoice_id IS NOT NULL THEN
    PERFORM 1 FROM public.sales_invoices WHERE id=_invoice_id AND status='posted'
      AND (_refund_kind <> 'credit' OR customer_id=_customer_id) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'تحقق من الفاتورة المرحلة والعميل'; END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=_warehouse) THEN RAISE EXCEPTION 'المستودع غير موجود'; END IF;
  IF _customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.customers WHERE id=_customer_id AND active) THEN
    RAISE EXCEPTION 'العميل غير موجود أو غير نشط';
  END IF;
  IF _refund_kind = 'credit' AND _customer_id IS NULL THEN RAISE EXCEPTION 'اختر عميلاً لرد القيمة إلى الحساب'; END IF;
  v_affects := (_refund_kind = 'cash');
  IF v_affects AND EXISTS (
    SELECT 1 FROM public.daily_cash_closings WHERE business_date = current_date AND currency_code = _currency_code
  ) THEN RAISE EXCEPTION 'تم إقفال الصندوق لهذه العملة اليوم'; END IF;
  INSERT INTO public.sales_returns (status, operation_id, invoice_id, customer_id, customer_name,
    warehouse_id, currency_code, exchange_rate_to_yer, refund_kind, payment_method, affects_drawer, notes, created_by)
  VALUES ('draft', _operation_id, _invoice_id, _customer_id, nullif(btrim(_customer_name),''), _warehouse,
    _currency_code, _rate_to_yer, _refund_kind, coalesce(nullif(btrim(_payment_method),''),'نقدي'),
    v_affects, nullif(btrim(_notes),''), auth.uid())
  RETURNING id INTO v_return_id;
  FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
    v_product := (line->>'product_id')::uuid;
    v_qty := (line->>'quantity')::numeric;
    v_price := (line->>'unit_price_yer')::numeric;
    v_condition := coalesce(line->>'condition','intact');
    v_disposition := coalesce(line->>'disposition','restock');
    IF v_qty IS NULL OR v_qty <= 0 OR v_price IS NULL OR v_price < 0
      OR v_condition NOT IN ('intact','damaged','other')
      OR v_disposition NOT IN ('restock','scrap','supplier_return') THEN
      RAISE EXCEPTION 'بيانات صنف غير صالحة في المرتجع';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=v_product) THEN RAISE EXCEPTION 'الصنف غير موجود'; END IF;
    IF v_disposition='supplier_return' AND NOT EXISTS(
      SELECT 1 FROM public.product_suppliers ps JOIN public.suppliers su ON su.id=ps.supplier_id
      WHERE ps.product_id=v_product AND ps.is_primary AND su.active
    ) THEN RAISE EXCEPTION 'حدد مورداً رئيسياً نشطاً للصنف أولاً'; END IF;
    line_id := nullif(line->>'original_line_id','')::uuid;
    base_qty := v_qty;
    IF NOT (v_qty < 'Infinity'::numeric AND v_price < 'Infinity'::numeric) THEN
      RAISE EXCEPTION 'بيانات رقمية غير صالحة';
    END IF;
    IF _invoice_id IS NOT NULL THEN
      SELECT count(*) INTO matches FROM public.sales_items WHERE invoice_id=_invoice_id AND product_id=v_product;
      SELECT * INTO src FROM public.sales_items WHERE invoice_id=_invoice_id AND product_id=v_product
        AND (id=line_id OR (line_id IS NULL AND matches=1));
      IF NOT FOUND THEN RAISE EXCEPTION 'حدد بند الفاتورة الأصلي'; END IF;
      line_id := src.id;
      IF src.conversion_factor IS NULL AND src.unit_name IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.products WHERE id=v_product AND unit=src.unit_name
          AND NOT EXISTS (SELECT 1 FROM public.product_units WHERE product_id=v_product AND unit_name=src.unit_name AND factor<>1)
      ) THEN RAISE EXCEPTION 'راجع معامل الوحدة التاريخي قبل إرجاع هذا البند'; END IF;
      IF v_price>src.unit_price_yer THEN RAISE EXCEPTION 'قيمة المرتجع تتجاوز سعر البيع'; END IF;
      -- Include the current draft so repeated lines cannot bypass the limit.
      SELECT coalesce(sum(ri.quantity),0) INTO v_returned
        FROM public.sales_return_items ri JOIN public.sales_returns r ON r.id=ri.return_id
        WHERE r.invoice_id=_invoice_id AND (r.status='posted' OR r.id=v_return_id)
          AND ri.product_id=v_product AND (ri.original_line_id=line_id OR ri.original_line_id IS NULL);
      IF v_returned+v_qty>src.quantity THEN RAISE EXCEPTION 'كمية المرتجع تتجاوز المتبقي للبند'; END IF;
      base_qty := v_qty*coalesce(src.conversion_factor,1);
    ELSIF line_id IS NOT NULL THEN
      RAISE EXCEPTION 'حدد الفاتورة الأصلية';
    END IF;
    INSERT INTO public.sales_return_items (return_id, product_id, quantity, unit_price_yer, condition, disposition, total_yer,original_invoice_id,original_line_id)
      VALUES (v_return_id, v_product, v_qty, v_price, v_condition, v_disposition, v_qty*v_price,_invoice_id,line_id);
    v_total := v_total + v_qty*v_price;
    INSERT INTO public.stock (product_id, warehouse_id, quantity, updated_at)
      VALUES (v_product, _warehouse, base_qty, now())
      ON CONFLICT (product_id, warehouse_id) DO UPDATE
        SET quantity = public.stock.quantity + excluded.quantity, updated_at = now();
    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
      VALUES (v_product, _warehouse, 'return_in', base_qty, auth.uid(), 'مرتجع');
    IF v_disposition = 'scrap' THEN
      UPDATE public.stock SET quantity = quantity - base_qty, updated_at = now()
        WHERE product_id=v_product AND warehouse_id=_warehouse;
      INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
        VALUES (v_product, _warehouse, 'return_out', -base_qty, auth.uid(), 'إتلاف مرتجع');
    ELSIF v_disposition = 'supplier_return' THEN
      UPDATE public.stock SET quantity = quantity - base_qty, updated_at = now()
        WHERE product_id=v_product AND warehouse_id=_warehouse;
      INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
        VALUES (v_product, _warehouse, 'return_out', -base_qty, auth.uid(), 'إرجاع للمورد');
    END IF;
  END LOOP;
  UPDATE public.sales_returns SET status='posted', posted_at=now(), subtotal_yer=v_total, total_yer=v_total
    WHERE id=v_return_id;
  FOR sup IN
    SELECT DISTINCT ps.supplier_id
    FROM public.sales_return_items ri
    JOIN public.product_suppliers ps ON ps.product_id = ri.product_id AND ps.is_primary
    JOIN public.suppliers s ON s.id = ps.supplier_id AND s.active
    WHERE ri.return_id = v_return_id AND ri.disposition = 'supplier_return'
  LOOP
    INSERT INTO public.supplier_returns (supplier_id, warehouse_id, status, notes, return_id, created_by)
      VALUES (sup.supplier_id, _warehouse, 'posted', 'مرتجع من العميل', v_return_id, auth.uid())
      RETURNING id INTO sr_id;
    INSERT INTO public.supplier_return_items (supplier_return_id, product_id, quantity, unit_cost)
      SELECT sr_id, ri.product_id, ri.quantity*coalesce(si.conversion_factor,1), coalesce(sn.unit_cost/nullif(si.conversion_factor,0),p.cost,0)
      FROM public.sales_return_items ri
      JOIN public.products p ON p.id = ri.product_id
      LEFT JOIN public.sales_items si ON si.id=ri.original_line_id
      LEFT JOIN public.sale_line_snapshots sn ON sn.line_id=si.id
      JOIN public.product_suppliers ps ON ps.product_id = ri.product_id AND ps.is_primary
      WHERE ri.return_id = v_return_id AND ri.disposition = 'supplier_return'
        AND ps.supplier_id = sup.supplier_id;
    UPDATE public.supplier_returns SET total_cost =
      (SELECT coalesce(sum(quantity*unit_cost),0) FROM public.supplier_return_items WHERE supplier_return_id = sr_id)
      WHERE id = sr_id;
  END LOOP;
  IF _refund_kind = 'credit' THEN
    UPDATE public.customers SET balance_yer = balance_yer - v_total, updated_at = now()
      WHERE id = _customer_id;
  ELSE
    INSERT INTO public.cash_transactions (source_type, source_id, currency_code, amount, rate_to_yer,
      payment_method, affects_drawer, created_by)
      VALUES ('return', v_return_id, _currency_code, -(v_total / _rate_to_yer), _rate_to_yer,
        coalesce(nullif(btrim(_payment_method),''),'نقدي'), true, auth.uid());
  END IF;
  RETURN v_return_id;
END $$;

REVOKE ALL ON FUNCTION public.post_return(uuid,uuid,uuid,text,uuid,text,numeric,text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_return(uuid,uuid,uuid,text,uuid,text,numeric,text,text,text,jsonb) TO authenticated;


-- Preserve journal routing and use the original sold-unit cost, even if catalog prices change.
DO $patch$
DECLARE def text := pg_get_functiondef('public.trg_journal_return()'::regprocedure);
  expr text := 'public.journal_unit_cost(i.product_id,si.unit_name)';
BEGIN
  IF position('sale_line_snapshots' IN def)>0 THEN RETURN; END IF;
  IF position(expr IN def)=0 THEN RAISE EXCEPTION 'Review deployed return journal before applying 0050'; END IF;
  EXECUTE replace(def,expr,'coalesce((SELECT sn.unit_cost FROM public.sale_line_snapshots sn WHERE sn.line_id=i.original_line_id),si.conversion_factor*public.journal_unit_cost(i.product_id,NULL),'||expr||')');
END $patch$;

-- 0013 permits purchase_return as entry_type. Keep supplier_return as the source/idempotency key.
DO $patch$
DECLARE def text := pg_get_functiondef('public.trg_journal_supplier_return()'::regprocedure);
BEGIN
  IF EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.journal_entries'::regclass
    AND conname='journal_entries_entry_type_check' AND pg_get_constraintdef(oid) LIKE '%purchase_return%'
    AND pg_get_constraintdef(oid) NOT LIKE '%supplier_return%') THEN
    EXECUTE replace(def, $old$public.auto_journal('supplier_return','supplier_return',$old$,
      $new$public.auto_journal('purchase_return','supplier_return',$new$);
  END IF;
END $patch$;

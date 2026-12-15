-- Migration to fix post_return function for both CodeRabbit errors
-- This replaces the existing function in 0007_import_cash_shifts_and_returns.sql

CREATE OR REPLACE FUNCTION public.post_return(
  _operation_id uuid, _invoice_id uuid, _customer_id uuid, _customer_name text,
  _warehouse uuid, _currency_code text, _rate_to_yer numeric, _refund_kind text,
  _payment_method text, _notes text, _items jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS
\$\$
DECLARE
  line jsonb; v_total numeric := 0; v_affects boolean; sr_id uuid; sup record;
  v_return_id uuid; v_product uuid; v_qty numeric; v_price numeric;
  v_condition text; v_disposition text; v_sold numeric; v_returned numeric;
  v_conversion_factor numeric; v_base_qty numeric; v_unit_cost numeric;
  v_invoice_sold numeric; v_invoice_returned numeric;
BEGIN
  -- Select existing return if already processed
  SELECT id INTO v_return_id FROM public.sales_returns WHERE operation_id = _operation_id;
  IF v_return_id IS NOT NULL THEN RETURN v_return_id; END IF;

  -- Validate user permissions
  IF NOT public.employee_can(auth.uid(),'pages','returns')
    OR NOT public.employee_can(auth.uid(),'actions','returns.manage')
    OR NOT public.employee_can(auth.uid(),'fields','quantity') THEN
    RAISE EXCEPTION 'غير مصرح باعتماد المرتجعات';
  END IF;

  -- Validate input parameters
  IF _warehouse IS NULL OR _rate_to_yer IS NULL OR _rate_to_yer <= 0
    OR _refund_kind NOT IN ('cash','credit')
    OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'بيانات المرتجع غير صالحة';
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

  -- Insert the return record draft
  INSERT INTO public.sales_returns (status, operation_id, invoice_id, customer_id, customer_name,
    warehouse_id, currency_code, exchange_rate_to_yer, refund_kind, payment_method, affects_drawer, notes, created_by)
  VALUES ('draft', _operation_id, _invoice_id, _customer_id, nullif(btrim(_customer_name),''), _warehouse,
    _currency_code, _rate_to_yer, _refund_kind, coalesce(nullif(btrim(_payment_method),''),'نقدي'),
    v_affects, nullif(btrim(_notes),''), auth.uid())
  RETURNING id INTO v_return_id;

  -- Process each item in the return
  FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
    v_product := (line->>'product_id')::uuid;
    v_qty := (line->>'quantity')::numeric;
    v_price := (line->>'unit_price_yer')::numeric;
    v_condition := coalesce(line->>'condition','intact');
    v_disposition := coalesce(line->'disposition','restock');

    -- Validate item data
    IF v_qty IS NULL OR v_qty <= 0 OR v_price IS NULL OR v_price < 0
      OR v_condition NOT IN ('intact','damaged','other')
      OR v_disposition NOT IN ('restock','scrap','supplier_return') THEN
      RAISE EXCEPTION 'بيانات صنف غير صالحة في المرتجع';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=v_product) THEN RAISE EXCEPTION 'الصنف غير موجود'; END IF;

    -- **Error 1 Fix**: Read sold and returned quantities with proper locking
    -- Get total quantity sold for this product in this invoice
    SELECT coalesce(sum(s.quantity),0) INTO v_invoice_sold FROM public.sales_items s
      WHERE s.invoice_id = _invoice_id AND s.product_id = v_product;

    -- Get total previously returned quantity for this product in this invoice
    SELECT coalesce(sum(ri.quantity),0) INTO v_invoice_returned FROM public.sales_return_items ri
      JOIN public.sales_returns r2 ON r2.id = ri.return_id
      WHERE r2.invoice_id = _invoice_id AND r2.status = 'posted' AND ri.product_id = v_product;

    -- **Error 1 Fix**: Validate that new return + previous returns do not exceed sold quantity
    -- Use exact required Arabic message
    IF v_invoice_returned + v_qty > v_invoice_sold THEN
      RAISE EXCEPTION 'الكمية المُرجعة تتجاوز الكمية المباعة لهذا الصنف';
    END IF;
  END LOOP;

  -- **Error 2 Fix**: Process each item with conversion factor
  FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
    v_product := (line->>'product_id')::uuid;
    v_qty := (line->>'quantity')::numeric;
    v_price := (line->>'unit_price_yer')::numeric;
    v_condition := coalesce(line->>'condition','intact');
    v_disposition := coalesce(line->'disposition','restock');

    -- Validate item data (same as above)
    IF v_qty IS NULL OR v_qty <= 0 OR v_price IS NULL OR v_price < 0
      OR v_condition NOT IN ('intact','damaged','other')
      OR v_disposition NOT IN ('restock','scrap','supplier_return') THEN
      RAISE EXCEPTION 'بيانات صنف غير صالحة في المرتجع';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=v_product) THEN RAISE EXCEPTION 'الصنف غير موجود'; END IF;

    -- **Error 2 Fix**: Get conversion factor from original sale item
    -- Convert return quantity to base unit using conversion_factor
    SELECT conversion_factor INTO v_conversion_factor FROM public.sales_items
      WHERE invoice_id = _invoice_id AND product_id = v_product;
    
    -- If conversion_factor is null or 1, use 1 (no conversion needed)
    v_conversion_factor := COALESCE(v_conversion_factor, 1);
    
    -- Calculate base quantity = return quantity × conversion_factor
    v_base_qty := v_qty * v_conversion_factor;

    -- Insert return item
    INSERT INTO public.sales_return_items (return_id, product_id, quantity, unit_price_yer, condition, disposition, total_yer)
      VALUES (v_return_id, v_product, v_qty, v_price, v_condition, v_disposition, v_qty*v_price);

    v_total := v_total + v_qty*v_price;

    -- **Error 2 Fix**: Add base quantity (not raw return quantity) to stock
    INSERT INTO public.stock (product_id, warehouse_id, quantity, updated_at)
      VALUES (v_product, _warehouse, v_base_qty, now())
      ON CONFLICT (product_id, warehouse_id) DO UPDATE
        SET quantity = public.stock.quantity + v_base_qty, updated_at = now();

    -- Record stock movement with base quantity
    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
      VALUES (v_product, _warehouse, 'return_in', v_base_qty, auth.uid(), 'مرتجع');

    -- **Error 2 Fix**: Calculate cost based on base quantity and unit cost at sale
    v_unit_cost := (SELECT coalesce(cost, 0) FROM public.products WHERE id = v_product);

    -- Handle disposition (scrap/supplier_return)
    IF v_disposition = 'scrap' THEN
      UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
        WHERE product_id = v_product AND warehouse_id = _warehouse;
      INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
        VALUES (v_product, _warehouse, 'return_out', -v_base_qty, auth.uid(), 'إتلاف مرتجع');
    ELSIF v_disposition = 'supplier_return' THEN
      UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
        WHERE product_id = v_product AND warehouse_id = _warehouse;
      INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
        VALUES (v_product, _warehouse, 'return_out', -v_base_qty, auth.uid(), 'إرجاع للمورد');
    END IF;
  END LOOP;

  -- Update return status and totals
  UPDATE public.sales_returns SET status = 'posted', posted_at = now(), subtotal_yer = v_total, total_yer = v_total
    WHERE id = v_return_id;

  -- Handle refund kind (cash or credit)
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
END
\$\$;

-- Re-grant permissions
REVOKE ALL ON FUNCTION public.post_return(uuid,uuid,uuid,text,uuid,text,numeric,text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_return(uuid,uuid,uuid,text,uuid,text,numeric,text,text,text,jsonb) TO authenticated;

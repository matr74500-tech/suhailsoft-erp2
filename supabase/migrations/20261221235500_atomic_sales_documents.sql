-- Companion documents keep separate headers and lines. These operations make the
-- existing workflow atomic and retain the sales page + draft permission.
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS converted_invoice_id uuid REFERENCES public.sales_invoices(id);
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS converted_invoice_id uuid REFERENCES public.sales_invoices(id);

ALTER TABLE public.sales_order_items ADD COLUMN IF NOT EXISTS unit_name text, ADD COLUMN IF NOT EXISTS line_discount_yer numeric NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.quotation_items ADD COLUMN IF NOT EXISTS unit_name text, ADD COLUMN IF NOT EXISTS line_discount_yer numeric NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.delivery_note_items ADD COLUMN IF NOT EXISTS unit_name text, ADD COLUMN IF NOT EXISTS line_discount_yer numeric NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS note text;

CREATE OR REPLACE FUNCTION public.save_companion_sales_document(
  _kind text, _id uuid, _header jsonb, _items jsonb
) RETURNS TABLE(id uuid, number bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  parent_table text; line_table text; parent_key text; header_columns text[];
  col_list text; updates text; item record; raw_status text; allowed_status text[];
  gross numeric := 0; qty_sum numeric := 0; discount numeric; tax numeric; line_discounts numeric:=0; saved_id uuid; saved_number bigint;
BEGIN
  IF NOT public.employee_can(auth.uid(),'pages','sales') OR NOT public.employee_can(auth.uid(),'actions','sales.draft')
    THEN RAISE EXCEPTION 'غير مصرح بحفظ مستند البيع' USING ERRCODE='42501'; END IF;

  header_columns := ARRAY['id','customer_id','customer_name','warehouse_id','currency_code','exchange_rate_to_yer','subtotal_yer','status','notes','sales_rep_id'];
  CASE _kind
    WHEN 'order' THEN
      parent_table:='sales_orders'; line_table:='sales_order_items'; parent_key:='order_id';
      allowed_status:=ARRAY['draft','confirmed','processing','ready','delivered','cancelled'];
      header_columns:=header_columns || ARRAY['discount_yer','tax_yer','total_yer','terms','order_date','delivery_date'];
    WHEN 'quote' THEN
      parent_table:='quotations'; line_table:='quotation_items'; parent_key:='quotation_id';
      allowed_status:=ARRAY['draft','sent','accepted','rejected','expired'];
      header_columns:=header_columns || ARRAY['discount_yer','tax_yer','total_yer','terms','quotation_date','valid_until'];
    WHEN 'delivery' THEN
      parent_table:='delivery_notes'; line_table:='delivery_note_items'; parent_key:='delivery_id';
      allowed_status:=ARRAY['draft','pending','out_for_delivery','delivered','partial','returned','cancelled'];
      header_columns:=header_columns || ARRAY['total_qty','delivery_date','driver_name','vehicle_no','delivery_address','source_invoice_id'];
    ELSE RAISE EXCEPTION 'نوع مستند البيع غير صالح';
  END CASE;

  IF _id IS NULL OR jsonb_typeof(_header) IS DISTINCT FROM 'object' OR jsonb_typeof(_items) IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'بيانات مستند البيع غير صالحة'; END IF;
  IF jsonb_array_length(_items) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'أدخل من 1 إلى 500 بند'; END IF;
  raw_status := _header->>'status';
  IF raw_status IS NULL OR NOT raw_status = ANY(allowed_status)
    THEN RAISE EXCEPTION 'حالة المستند غير صالحة'; END IF;

  FOR item IN SELECT * FROM jsonb_to_recordset(_items)
    AS x(product_id uuid, quantity numeric, unit_price_yer numeric, price_tier text, line_discount_yer numeric)
  LOOP
    IF item.product_id IS NULL OR item.quantity IS NULL OR item.quantity <= 0
      OR item.unit_price_yer IS NULL OR item.unit_price_yer < 0 OR coalesce(item.line_discount_yer,0) < 0
      OR coalesce(item.line_discount_yer,0) > item.quantity*item.unit_price_yer THEN RAISE EXCEPTION 'الكمية أو السعر غير صالح في أحد البنود'; END IF;
    gross:=gross+item.quantity*item.unit_price_yer;
    line_discounts:=line_discounts+coalesce(item.line_discount_yer,0);
    qty_sum:=qty_sum+item.quantity;
  END LOOP;
  discount:=coalesce((_header->>'discount_yer')::numeric,0);
  tax:=coalesce((_header->>'tax_yer')::numeric,0);
  IF (_kind <> 'delivery' AND abs(discount-line_discounts) > 0.005) OR discount < 0 OR discount > gross OR tax < 0 OR coalesce((_header->>'exchange_rate_to_yer')::numeric,0) <= 0
    THEN RAISE EXCEPTION 'الخصم أو الضريبة أو سعر الصرف غير صالح'; END IF;
  _header:=_header || jsonb_build_object('id',_id,'subtotal_yer',gross,'discount_yer',discount,'tax_yer',tax,'total_yer',gross-discount+tax,'total_qty',qty_sum);

  SELECT string_agg(format('%I',column_name),','), string_agg(format('%1$I=excluded.%1$I',column_name),',') FILTER(WHERE column_name<>'id')
    INTO col_list,updates FROM unnest(header_columns) AS column_name;
  EXECUTE format(
    'INSERT INTO public.%1$I AS source (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I,$1)
     ON CONFLICT (id) DO UPDATE SET %3$s WHERE source.status NOT IN (''converted'',''invoiced'')
     RETURNING source.id,source.number', parent_table,col_list,updates)
    INTO saved_id,saved_number USING _header;
  IF saved_id IS NULL THEN RAISE EXCEPTION 'لا يمكن تعديل مستند سبق تحويله إلى فاتورة'; END IF;

  EXECUTE format('DELETE FROM public.%I WHERE %I=$1',line_table,parent_key) USING saved_id;
  EXECUTE format(
    'INSERT INTO public.%I (%I,product_id,quantity,unit_price_yer,price_tier,total_yer,unit_name,line_discount_yer,note)
     SELECT $1, product_id,quantity,unit_price_yer,coalesce(nullif(price_tier,''''),''price''),quantity*unit_price_yer,unit_name,coalesce(line_discount_yer,0),note
     FROM jsonb_to_recordset($2) AS x(product_id uuid,quantity numeric,unit_price_yer numeric,price_tier text,unit_name text,line_discount_yer numeric,note text)',line_table,parent_key)
    USING saved_id,_items;
  RETURN QUERY SELECT saved_id,saved_number;
END;
$$;

CREATE OR REPLACE FUNCTION public.convert_companion_sales_document(
  _kind text, _id uuid
) RETURNS TABLE(id uuid, number bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  parent_table text; line_table text; parent_key text; converted_status text; eligible text[];
  source_doc jsonb; items jsonb; rate numeric; invoice_id uuid; existing_line_discounts numeric;
BEGIN
  IF NOT public.employee_can(auth.uid(),'pages','sales')
    OR NOT public.employee_can(auth.uid(),'actions','sales.draft')
    OR NOT public.employee_can(auth.uid(),'actions','sales.post')
    THEN RAISE EXCEPTION 'غير مصرح بتحويل مستند البيع' USING ERRCODE='42501'; END IF;
  CASE _kind
    WHEN 'order' THEN
      parent_table:='sales_orders'; line_table:='sales_order_items'; parent_key:='order_id';
      converted_status:='invoiced'; eligible:=ARRAY['ready','delivered'];
    WHEN 'quote' THEN
      parent_table:='quotations'; line_table:='quotation_items'; parent_key:='quotation_id';
      converted_status:='converted'; eligible:=ARRAY['accepted','sent'];
    ELSE RAISE EXCEPTION 'نوع مستند البيع غير صالح للتحويل';
  END CASE;
  EXECUTE format('SELECT to_jsonb(d) FROM public.%I d WHERE d.id=$1 FOR UPDATE',parent_table) INTO source_doc USING _id;
  IF source_doc IS NULL THEN RAISE EXCEPTION 'المستند غير موجود'; END IF;
  invoice_id:=(source_doc->>'converted_invoice_id')::uuid;
  IF invoice_id IS NULL THEN
    IF NOT (source_doc->>'status')=ANY(eligible) THEN RAISE EXCEPTION 'حالة المستند لا تسمح بالتحويل'; END IF;
    SELECT rate_to_yer INTO rate FROM public.exchange_rates WHERE currency_code=source_doc->>'currency_code'
      ORDER BY effective_at DESC, created_at DESC LIMIT 1;
    IF rate IS NULL OR rate <= 0 THEN RAISE EXCEPTION 'لا يوجد سعر صرف محدّث لعملة الفاتورة'; END IF;
    EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''product_id'',product_id,''quantity'',quantity,
      ''unit_price_yer'',unit_price_yer,''price_tier'',price_tier,''unit_name'',unit_name,''line_discount_yer'',line_discount_yer,''note'',note) ORDER BY id),
      coalesce(sum(line_discount_yer),0) FROM public.%I WHERE %I=$1',line_table,parent_key)
      INTO items,existing_line_discounts USING _id;
    IF items IS NULL THEN RAISE EXCEPTION 'المستند لا يحتوي على بنود'; END IF;
    invoice_id:=public.save_sale_draft(NULL,(source_doc->>'customer_id')::uuid,source_doc->>'customer_name',
      (source_doc->>'warehouse_id')::uuid,source_doc->>'currency_code',rate,'credit',false,0,
      greatest(0,coalesce((source_doc->>'discount_yer')::numeric,0)-existing_line_discounts),coalesce((source_doc->>'tax_yer')::numeric,0),
      concat(CASE _kind WHEN 'order' THEN 'محول من أمر #' ELSE 'محول من عرض #' END,source_doc->>'number'),
      items,NULL,false,NULL,NULL);
    EXECUTE format('UPDATE public.%I SET status=$1,converted_invoice_id=$2 WHERE id=$3',parent_table)
      USING converted_status,invoice_id,_id;
  END IF;
  RETURN QUERY SELECT s.id,s.number FROM public.sales_invoices s WHERE s.id=invoice_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_companion_sales_document(text,uuid,jsonb,jsonb), public.convert_companion_sales_document(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_companion_sales_document(text,uuid,jsonb,jsonb), public.convert_companion_sales_document(text,uuid) TO authenticated;

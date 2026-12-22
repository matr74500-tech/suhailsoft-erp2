BEGIN;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('95000000-0000-4000-8000-000000000001','companion-sales@example.invalid','{}'),
 ('95000000-0000-4000-8000-000000000002','companion-denied@example.invalid','{}'),
 ('95000000-0000-4000-8000-000000000006','companion-admin@example.invalid','{}');
INSERT INTO public.user_roles(user_id,role) VALUES ('95000000-0000-4000-8000-000000000006','admin');
SELECT set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000006',true);
INSERT INTO public.employee_permissions(user_id,pages,actions) VALUES
 ('95000000-0000-4000-8000-000000000001',ARRAY['sales'],ARRAY['sales.draft','sales.post','sales.override_price']),
 ('95000000-0000-4000-8000-000000000002',ARRAY['sales'],ARRAY[]::text[]);
INSERT INTO public.warehouses(id,name) VALUES ('95000000-0000-4000-8000-000000000003','Document warehouse');
INSERT INTO public.customers(id,name) VALUES ('95000000-0000-4000-8000-000000000004','Document client');
INSERT INTO public.products(id,name,code,unit,price,pack_capacity) VALUES ('95000000-0000-4000-8000-000000000005','Documents item','COMPANION','حبة',20,12);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000002',true);
DO $$
BEGIN
  PERFORM public.save_companion_sales_document('quote',gen_random_uuid(),'{}','[]');
  RAISE EXCEPTION 'unauthorized saving was accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

SELECT set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE
  wh uuid := '95000000-0000-4000-8000-000000000003';
  customer uuid := '95000000-0000-4000-8000-000000000004';
  product uuid := '95000000-0000-4000-8000-000000000005';
  q uuid := gen_random_uuid(); o uuid := gen_random_uuid(); d uuid := gen_random_uuid(); invoice uuid; retry uuid;
  header jsonb; lines jsonb;
BEGIN
  header:=jsonb_build_object('warehouse_id',wh,'customer_id',customer,'customer_name','Document client','currency_code','YER',
   'exchange_rate_to_yer',1,'status','draft','notes','','terms','Terms','quotation_date',current_date,'valid_until',current_date,
   'delivery_date',current_date,'order_date',current_date,'driver_name','','vehicle_no','','delivery_address','','discount_yer',5,'tax_yer',2);
  lines:=jsonb_build_array(jsonb_build_object('product_id',product,'quantity',2,'unit_price_yer',240,'price_tier','price',
    'unit_name','كرتون','line_discount_yer',5,'note','landed'));

  PERFORM public.save_companion_sales_document('quote',q,header,lines);
  IF NOT EXISTS(SELECT 1 FROM public.quotations WHERE id=q AND total_yer=477 AND status='draft')
    OR NOT EXISTS(SELECT 1 FROM public.quotation_items WHERE quotation_id=q AND line_discount_yer=5 AND unit_name='كرتون' AND note='landed')
    THEN RAISE EXCEPTION 'quote payload did not persist'; END IF;

  BEGIN
    PERFORM public.save_companion_sales_document('quote',q,header||'{"notes":"must roll back"}',
      lines||jsonb_build_array(jsonb_build_object('product_id',gen_random_uuid(),'quantity',1,'unit_price_yer',20,'line_discount_yer',0)));
    RAISE EXCEPTION 'invalid child row unexpectedly saved';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.quotations WHERE id=q AND notes<> '')
    OR (SELECT count(*) FROM public.quotation_items WHERE quotation_id=q) <>1 THEN
    RAISE EXCEPTION 'failed child insertion did not roll back';
  END IF;

  PERFORM public.save_companion_sales_document('quote',q,header||'{"status":"accepted"}',lines);
  SELECT id INTO STRICT invoice FROM public.convert_companion_sales_document('quote',q);
  SELECT id INTO STRICT retry FROM public.convert_companion_sales_document('quote',q);
  IF invoice<>retry OR NOT EXISTS(SELECT 1 FROM public.sales_invoices WHERE id=invoice AND status='draft' AND total_yer=477)
    OR NOT EXISTS(SELECT 1 FROM public.sales_items WHERE invoice_id=invoice AND unit_name='كرتون' AND quantity=2 AND unit_price_yer=240 AND line_discount_yer=5) THEN
    RAISE EXCEPTION 'quote conversion lost detail or was not idempotent';
  END IF;

  BEGIN
    PERFORM public.save_companion_sales_document('quote',q,header,lines);
    RAISE EXCEPTION 'converted quote returned to draft' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  PERFORM public.save_companion_sales_document('order',o,header||'{"status":"ready"}',lines);
  SELECT id INTO STRICT invoice FROM public.convert_companion_sales_document('order',o);
  IF NOT EXISTS(SELECT 1 FROM public.sales_orders WHERE id=o AND status='invoiced' AND converted_invoice_id=invoice) THEN
    RAISE EXCEPTION 'order not connected to its draft invoice';
  END IF;
  PERFORM public.save_companion_sales_document('delivery',d,header||'{"status":"out_for_delivery","discount_yer":0,"tax_yer":0}',lines);
  IF NOT EXISTS(SELECT 1 FROM public.delivery_notes WHERE id=d AND total_qty=2 AND status='out_for_delivery')
    OR NOT EXISTS(SELECT 1 FROM public.delivery_note_items WHERE delivery_id=d AND note='landed') THEN
    RAISE EXCEPTION 'delivery note and items not committed together';
  END IF;
END $$;
ROLLBACK;

BEGIN;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(auth.uid(),'service-test@example.invalid','{}');
INSERT INTO public.user_roles(user_id,role) VALUES(auth.uid(),'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.warehouses(id,name) VALUES('70000000-0000-4000-8000-000000000002','Service test warehouse');
INSERT INTO public.products(id,name,code,unit,price,cost) VALUES('70000000-0000-4000-8000-000000000003','Test material','SERVICE-TEST','each',100,20);
INSERT INTO public.stock(product_id,warehouse_id,quantity) VALUES('70000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002',10);
INSERT INTO public.wallets_(name) VALUES('Service test wallet');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  prod constant uuid:='70000000-0000-4000-8000-000000000003';
  wh constant uuid:='70000000-0000-4000-8000-000000000002';
  free_id uuid:=gen_random_uuid(); mixed_id uuid:=gen_random_uuid(); cancel_id uuid:=gen_random_uuid(); op uuid:=gen_random_uuid();
  kind uuid; wallet uuid; input jsonb; mats jsonb; r public.service_orders;
BEGIN
  IF has_function_privilege('anon','public.save_service_order(uuid,uuid,integer,jsonb,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.service_move_stock(uuid,uuid,integer)','EXECUTE')
     OR has_table_privilege('authenticated','public.service_orders','UPDATE') THEN
    RAISE EXCEPTION 'unsafe service permissions';
  END IF;
  kind:=public.save_service_type(NULL,'عمل قابل للتخصيص','صيانة',100,'optional',true);
  input:=jsonb_build_object('service_type_id',kind,'received_by','الاستقبال','performers',ARRAY['الأول','الثاني'],
    'quantity',1,'revenue',100,'labor_cost',10,'other_cost',5,
    'currency_code','YER','payment_method','cash','status','completed','service_date',current_date);
  PERFORM public.save_service_order(free_id,op,0,input,'[]');
  PERFORM public.save_service_order(free_id,op,0,input,'[]');
  SELECT * INTO STRICT r FROM public.service_orders WHERE id=free_id;
  IF r.net_profit<>85 OR r.revision<>1 OR cardinality(r.performers)<>2 THEN RAISE EXCEPTION 'incorrect profit or replay'; END IF;
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>10
    OR EXISTS (SELECT 1 FROM public.stock_movements WHERE product_id=prod) THEN RAISE EXCEPTION 'no-material service changed stock'; END IF;
  SELECT id INTO STRICT wallet FROM public.service_wallet_options() WHERE name='Service test wallet';
  mats:=jsonb_build_array(jsonb_build_object('product_id',prod,'warehouse_id',wh,'quantity',2,'unit_cost',1),
      jsonb_build_object('description','مادة خارجية','quantity',1,'unit_cost',3));
  PERFORM public.save_service_order(mixed_id,gen_random_uuid(),0,input||jsonb_build_object('status','pending','payment_method','wallet','wallet_id',wallet),mats);
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>10 THEN RAISE EXCEPTION 'pending service changed stock'; END IF;
  PERFORM public.save_service_order(mixed_id,gen_random_uuid(),1,input||jsonb_build_object('payment_method','wallet','wallet_id',wallet),mats);
  SELECT * INTO STRICT r FROM public.service_orders WHERE id=mixed_id;
  IF r.material_cost<>43 OR r.net_profit<>42 OR (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>8
    THEN RAISE EXCEPTION 'stock/manual material calculation incorrect'; END IF;
  BEGIN
    PERFORM public.save_service_order(mixed_id,gen_random_uuid(),2,input,
      jsonb_build_array(jsonb_build_object('product_id',prod,'warehouse_id',wh,'quantity',100)));
    RAISE EXCEPTION 'insufficient stock accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'الرصيد المخزني%' THEN RAISE; END IF; END;
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>8
    OR (SELECT revision FROM public.service_orders WHERE id=mixed_id)<>2 THEN RAISE EXCEPTION 'failed edit did not roll back'; END IF;
  PERFORM public.save_service_order(mixed_id,gen_random_uuid(),2,input,'[]');
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>10 THEN RAISE EXCEPTION 'completed edit did not restore stock'; END IF;
  PERFORM public.save_service_order(mixed_id,gen_random_uuid(),3,'{"status":"cancelled"}','[]');
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>10 THEN RAISE EXCEPTION 'cancel restored unconsumed stock'; END IF;
  PERFORM public.save_service_order(cancel_id,gen_random_uuid(),0,input,mats);
  op:=gen_random_uuid();
  PERFORM public.save_service_order(cancel_id,op,1,'{"status":"cancelled"}','[]');
  PERFORM public.save_service_order(cancel_id,op,1,'{"status":"cancelled"}','[]');
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>10 THEN RAISE EXCEPTION 'stock cancellation applied incorrectly'; END IF;
  IF (public.list_service_orders('{}',0)->>'revenue_yer')::numeric<>100 THEN RAISE EXCEPTION 'summary totals include cancelled orders'; END IF;
END
$test$;
RESET ROLE;
DO $test$
BEGIN
  IF EXISTS (SELECT 1 FROM public.general_ledger WHERE source_table='service_order' GROUP BY source_key HAVING sum(debit)<>sum(credit))
    OR (SELECT sum(credit-debit) FROM public.general_ledger WHERE source_table='service_order' AND account_code='4195')<>100
    OR (SELECT sum(amount) FROM public.cash_transactions WHERE source_type='service_order')<>100
    OR (SELECT count(*) FROM public.stock_movements WHERE product_id='70000000-0000-4000-8000-000000000003')<>4
    THEN RAISE EXCEPTION 'service ledger, cash or inventory movements did not reconcile'; END IF;
END
$test$;
ROLLBACK;

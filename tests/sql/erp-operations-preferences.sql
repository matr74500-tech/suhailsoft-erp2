BEGIN;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('90000000-0000-4000-8000-000000000001','next-admin@example.invalid','{}'),
 ('90000000-0000-4000-8000-000000000002','next-staff@example.invalid','{}'),
 ('90000000-0000-4000-8000-000000000007','next-restricted@example.invalid','{}');
INSERT INTO public.user_roles(user_id,role) VALUES ('90000000-0000-4000-8000-000000000001','admin') ON CONFLICT DO NOTHING;
INSERT INTO public.employee_permissions(user_id,pages,actions)
 VALUES ('90000000-0000-4000-8000-000000000002',ARRAY['notifications'],ARRAY[]::text[]),
 ('90000000-0000-4000-8000-000000000007',ARRAY['sales'],ARRAY[]::text[]);
INSERT INTO public.user_roles(user_id,role) VALUES ('90000000-0000-4000-8000-000000000007','storekeeper') ON CONFLICT DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
INSERT INTO public.notification_preferences(kind,enabled) VALUES ('low_stock',false);
UPDATE public.loyalty_program SET enabled=true;
DO $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.notification_preferences WHERE kind='low_stock' AND NOT enabled)
    THEN RAISE EXCEPTION 'notification preference was not saved'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.notification_preferences) THEN RAISE EXCEPTION 'foreign preferences leaked'; END IF;
  IF public.dashboard_receipt_collections(current_date,current_date) IS NOT NULL THEN RAISE EXCEPTION 'cash permission ignored'; END IF;
  BEGIN
    INSERT INTO public.notification_preferences(user_id,kind,enabled) VALUES ('90000000-0000-4000-8000-000000000001','sale_posted',true);
    RAISE EXCEPTION 'cross-user write succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
INSERT INTO public.notification_preferences(kind,enabled) VALUES ('low_stock',true);
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000007',true);
DO $$
BEGIN
  INSERT INTO public.notification_preferences(kind,enabled) VALUES ('low_stock',true);
  RAISE EXCEPTION 'explicit storekeeper restrictions were bypassed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
INSERT INTO public.customers(id,name) VALUES ('90000000-0000-4000-8000-000000000003','Loyalty customer');
INSERT INTO public.warehouses(id,name) VALUES ('90000000-0000-4000-8000-000000000004','Loyalty warehouse');
INSERT INTO public.products(id,name,code,unit,price) VALUES ('90000000-0000-4000-8000-000000000005','Loyalty item','LOYALTY','each',100);
INSERT INTO public.stock(product_id,warehouse_id,quantity) VALUES ('90000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000004',50);
INSERT INTO public.vouchers(kind,status,amount,currency_code,exchange_rate_to_yer,document_date)
 VALUES ('receipt','posted',17,'YER',1,'1999-12-31'),('receipt','draft',50,'YER',1,'1999-12-31'),
 ('payment','posted',99,'YER',1,'1999-12-31'),('receipt','posted',20,'YER',1,'2000-01-01');
INSERT INTO public.loyalty_rewards(id,name,description,points_cost,type,value)
 VALUES ('90000000-0000-4000-8000-000000000006','Test reward','Fixture',100,'discount_fixed',10);

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  person uuid := '90000000-0000-4000-8000-000000000003';
  wh uuid := '90000000-0000-4000-8000-000000000004';
  prod uuid := '90000000-0000-4000-8000-000000000005';
  reward uuid := '90000000-0000-4000-8000-000000000006';
  earn_id uuid := gen_random_uuid();
  redeem_id uuid := gen_random_uuid();
  taxed_id uuid := gen_random_uuid();
  items jsonb;
BEGIN
  IF public.dashboard_receipt_collections('1999-12-31','1999-12-31') <> 17
    THEN RAISE EXCEPTION 'collection should include only posted receipts in the selected period'; END IF;
  items := jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',2,'unit_price_yer',100,'price_tier','price','warehouse_id',wh,'unit_name','each'));
  PERFORM public.save_sale_draft(earn_id,person,'Loyalty customer',wh,'YER',1,'credit',false,0,0,0,'',items,current_date,false,null,null);
  PERFORM public.post_sale(earn_id);
  IF public.loyalty_balance(person) <> 200 THEN RAISE EXCEPTION 'earning did not post'; END IF;
  PERFORM public.save_sale_draft(redeem_id,person,'Loyalty customer',wh,'YER',1,'credit',false,0,10,0,'',items,current_date,false,null,null);
  PERFORM public.set_loyalty_draft_reward(redeem_id,reward);
  PERFORM public.post_sale(redeem_id);
  IF public.loyalty_balance(person) <> 290 THEN RAISE EXCEPTION 'redemption was not atomic'; END IF;
  PERFORM public.post_return(gen_random_uuid(),earn_id,person,'Loyalty customer',wh,'YER',1,'credit','credit','',
    jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,'unit_price_yer',100)));
  IF public.loyalty_balance(person) <> 190 THEN RAISE EXCEPTION 'partial return did not reverse earnings'; END IF;
  PERFORM public.save_sale_draft(taxed_id,person,'Loyalty customer',wh,'YER',1,'credit',false,0,0,5,'',
    jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,'unit_price_yer',100,'line_tax_yer',7,'price_tier','price')),current_date,false,null,null);
  PERFORM public.post_sale(taxed_id);
  IF public.loyalty_balance(person) <> 290 THEN RAISE EXCEPTION 'tax should not earn loyalty points'; END IF;
END $$;
ROLLBACK;

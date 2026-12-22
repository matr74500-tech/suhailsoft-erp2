BEGIN;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('96000000-0000-4000-8000-000000000001','order-user@example.invalid','{}'),
 ('96000000-0000-4000-8000-000000000002','order-other@example.invalid','{}'),
 ('96000000-0000-4000-8000-000000000003','order-admin@example.invalid','{}');
INSERT INTO public.user_roles(user_id,role) VALUES ('96000000-0000-4000-8000-000000000003','admin');
INSERT INTO public.employee_permissions(user_id,pages,actions) VALUES
 ('96000000-0000-4000-8000-000000000001',ARRAY['purchase_orders'],ARRAY['purchase_orders.manage']),
 ('96000000-0000-4000-8000-000000000002',ARRAY['purchase_orders'],ARRAY['purchase_orders.manage']);
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000003',true);
INSERT INTO public.suppliers(id,name) VALUES ('96000000-0000-4000-8000-000000000004','Purchase test supplier');
INSERT INTO public.warehouses(id,name) VALUES ('96000000-0000-4000-8000-000000000005','Purchase test warehouse');
INSERT INTO public.products(id,name,code,price) VALUES ('96000000-0000-4000-8000-000000000006','Purchase test product','TEST-ORDER',20);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE
  supplier uuid:='96000000-0000-4000-8000-000000000004'; wh uuid:='96000000-0000-4000-8000-000000000005';
  item uuid:='96000000-0000-4000-8000-000000000006'; draft uuid:=gen_random_uuid(); bad uuid:=gen_random_uuid();
  items jsonb;
BEGIN
  items:=jsonb_build_array(jsonb_build_object('product_id',item,'quantity',2,'unit_cost',12));
  IF public.save_purchase_order_draft_offline(draft,supplier,wh,'initial',items) <> draft
     THEN RAISE EXCEPTION 'new draft did not retain client identity'; END IF;
  PERFORM public.save_purchase_order_draft_offline(draft,supplier,wh,'retry',items);
  IF (SELECT count(*) FROM public.purchase_order_items WHERE order_id=draft) <> 1 THEN
    RAISE EXCEPTION 'retry duplicated draft lines';
  END IF;
  BEGIN
    PERFORM public.save_purchase_order_draft_offline(bad,supplier,wh,'invalid','[]');
    RAISE EXCEPTION 'empty draft was accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.purchase_orders WHERE id=bad) THEN
    RAISE EXCEPTION 'invalid purchase draft left a header';
  END IF;
  PERFORM set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000002',true);
  BEGIN
    PERFORM public.save_purchase_order_draft_offline(draft,supplier,wh,'other user',items);
    RAISE EXCEPTION 'cross-owner save was accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  PERFORM set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000001',true);
  PERFORM public.submit_purchase_order(draft);
  BEGIN
    PERFORM public.save_purchase_order_draft_offline(draft,supplier,wh,'late sync',items);
    RAISE EXCEPTION 'received/ordered document was changed by old local save' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.purchase_orders WHERE id=draft AND status='ordered' AND notes='retry') THEN
    RAISE EXCEPTION 'submitted order changed or lost';
  END IF;
END;
$$;
ROLLBACK;

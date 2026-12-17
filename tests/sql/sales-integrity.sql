
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (auth.uid(), 'shift-smoke@example.invalid', '{}');
INSERT INTO public.warehouses (id, name)
VALUES ('10000000-0000-4000-8000-000000000002', 'Shift smoke warehouse');
INSERT INTO public.products (id, name, code, unit, price, cost)
VALUES ('10000000-0000-4000-8000-000000000003', 'Shift smoke product', 'SHIFT-SMOKE', 'each', 100, 40);
INSERT INTO public.stock (product_id, warehouse_id, quantity)
VALUES ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 25);


INSERT INTO public.shelf_stock(product_id,warehouse_id,shelf,quantity)
SELECT product_id,warehouse_id,'A1',25 FROM public.stock;
INSERT INTO public.general_ledger(account_code,source_table,source_key,description)
VALUES ('1000','synthetic',gen_random_uuid(),'test');
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
('10000000-0000-4000-8000-000000000006','staff@example.invalid','{}');
INSERT INTO public.employee_permissions(user_id,pages) VALUES
('10000000-0000-4000-8000-000000000006','{sales}');
SET ROLE authenticated;
DO $$
DECLARE
  wh uuid := '10000000-0000-4000-8000-000000000002';
  prod uuid := '10000000-0000-4000-8000-000000000003';
  inv uuid; sold uuid; item jsonb;
BEGIN
  IF NOT EXISTS(SELECT FROM public.general_ledger WHERE description='test') THEN RAISE EXCEPTION 'admin ledger'; END IF;
  UPDATE public.profiles SET sale_warehouse_preference='{"automatic":true}' WHERE id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'preference write'; END IF;
  inv := public.save_sale_draft(NULL,NULL,'Walk-in',wh,'YER',1,'نقدي',true,2500,0,0,'units',
    jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',2,'unit_price_yer',1200,'unit_name','درزن'),
                      jsonb_build_object('product_id',prod,'quantity',1,'unit_price_yer',100,'unit_name','each')),
                      NULL,false,NULL,NULL);
  PERFORM public.post_sale(inv);
  SELECT id INTO STRICT sold FROM public.sales_items WHERE invoice_id=inv AND conversion_factor=12;
  IF (SELECT shelf FROM public.sale_line_snapshots WHERE line_id=sold) IS DISTINCT FROM 'A1'
    OR (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>0 THEN
    RAISE EXCEPTION 'sale snapshot or stock mismatch'; END IF;
END $$;
RESET ROLE;
UPDATE public.products SET cost=99;
INSERT INTO public.suppliers(name) VALUES ('Test supplier');
INSERT INTO public.product_suppliers(product_id,supplier_id,is_primary)
SELECT p.id,s.id,true FROM public.products p CROSS JOIN public.suppliers s WHERE s.name='Test supplier';
SET ROLE authenticated;
DO $$
DECLARE
  wh uuid := '10000000-0000-4000-8000-000000000002';
  prod uuid := '10000000-0000-4000-8000-000000000003';
  inv uuid; sold uuid; item jsonb; op uuid := gen_random_uuid(); ret uuid;
BEGIN
  SELECT invoice_id,id INTO STRICT inv,sold FROM public.sales_items WHERE conversion_factor=12;
  item:=jsonb_build_object('product_id',prod,'quantity',1,'unit_price_yer',1200,'original_line_id',sold);
  ret:=public.post_return(op,inv,NULL,'Walk-in',wh,'YER',1,'cash','نقدي','units',jsonb_build_array(item));
  IF public.post_return(op,inv,NULL,'Walk-in',wh,'YER',1,'cash','نقدي','units',jsonb_build_array(item))<>ret
     OR NOT EXISTS(SELECT FROM public.journal_entries WHERE source_id=ret AND total_debit_base=1680 AND total_credit_base=1680)
     THEN RAISE EXCEPTION 'return replay or historical cost'; END IF;
  BEGIN
    PERFORM public.post_return(gen_random_uuid(),inv,NULL,'Walk-in',wh,'YER',1,'cash','نقدي','units',jsonb_build_array(item,item));
    RAISE EXCEPTION 'duplicate accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'كمية المرتجع تتجاوز%' THEN RAISE; END IF;
  END;
  SELECT id INTO STRICT sold FROM public.sales_items WHERE conversion_factor=1;
  ret:=public.post_return(gen_random_uuid(),inv,NULL,'Walk-in',wh,'YER',1,'cash','نقدي','supplier',
    jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,'unit_price_yer',100,'original_line_id',sold,'disposition','supplier_return')));
  IF NOT EXISTS(SELECT FROM public.supplier_returns sr JOIN public.journal_entries je ON je.source_id=sr.id
    WHERE sr.return_id=ret AND sr.total_cost=40 AND je.source_type='supplier_return' AND je.entry_type='purchase_return'
      AND je.total_debit_base=40 AND je.total_credit_base=40)
    THEN RAISE EXCEPTION 'supplier return cost'; END IF;
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>12 THEN RAISE EXCEPTION 'incorrect base quantity'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000006',false);
DO $$ BEGIN
  IF EXISTS(SELECT FROM public.general_ledger) OR EXISTS(SELECT line_id FROM public.sale_line_snapshots)
     OR EXISTS(SELECT FROM public.profiles WHERE sale_warehouse_preference IS NOT NULL)
     THEN RAISE EXCEPTION 'staff visibility'; END IF;
END $$;

BEGIN;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (auth.uid(), 'named-cash@example.invalid', '{}');
INSERT INTO public.warehouses (id, name) VALUES ('10000000-0000-4000-8000-000000000002', 'Named cash warehouse');
INSERT INTO public.products (id, name, code, unit, price, cost)
VALUES ('10000000-0000-4000-8000-000000000003', 'Named cash product', 'NAMED-CASH', 'each', 100, 40);
INSERT INTO public.stock (product_id, warehouse_id, quantity)
VALUES ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 10);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  method text; sale uuid; currency text; rate numeric; received numeric; excess numeric;
  wh constant uuid := '10000000-0000-4000-8000-000000000002';
  prod constant uuid := '10000000-0000-4000-8000-000000000003';
  items jsonb := jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,
    'unit_price_yer',100,'price_tier','price','warehouse_id',wh,'unit_name','each'));
BEGIN
  FOREACH method IN ARRAY ARRAY['cash', 'نقدي', 'نقدي YER', 'الدفع نقدي', 'سعودي SAR'] LOOP
    currency := CASE WHEN method = 'سعودي SAR' THEN 'SAR' ELSE 'YER' END;
    rate := CASE WHEN currency = 'SAR' THEN 140 ELSE 1 END;
    received := CASE WHEN currency = 'SAR' THEN 1 ELSE 120 END;
    excess := received * rate - 100;
    sale := public.save_sale_draft(NULL,NULL,'Walk-in',wh,currency,rate,method,true,received,0,0,'',items,NULL,false,NULL,NULL);
    PERFORM public.post_sale_offline(sale,gen_random_uuid());
    IF NOT EXISTS (SELECT 1 FROM public.cash_transactions WHERE source_id=sale AND amount=received AND currency_code=currency)
       OR NOT EXISTS (SELECT 1 FROM public.general_ledger WHERE source_key=sale AND account_code='4100' AND credit=excess)
       OR NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE source_id=sale AND total_debit_base=140+excess AND total_credit_base=140+excess) THEN
      RAISE EXCEPTION 'Cash overpayment was not recorded correctly for %', method;
    END IF;
  END LOOP;
  BEGIN
    PERFORM public.save_sale_draft(NULL,NULL,'Walk-in',wh,'YER',1,'card',false,120,0,0,'',items,NULL,false,NULL,NULL);
    RAISE EXCEPTION 'Electronic excess unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'المبلغ المدفوع أكبر من إجمالي الفاتورة%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.save_sale_draft(NULL,NULL,'Walk-in',wh,'YER',1,'نقدي YER',false,120,0,0,'',items,NULL,false,NULL,NULL);
    RAISE EXCEPTION 'Excess without drawer impact unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'المبلغ المدفوع أكبر من إجمالي الفاتورة%' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;

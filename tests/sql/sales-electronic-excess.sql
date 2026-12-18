BEGIN;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
INSERT INTO auth.users (id,email,raw_user_meta_data) VALUES(auth.uid(),'electronic@example.invalid','{}');
INSERT INTO public.warehouses(id,name) VALUES('10000000-0000-4000-8000-000000000002','Electronic warehouse');
INSERT INTO public.products(id,name,code,unit,price,cost)
VALUES('10000000-0000-4000-8000-000000000003','Electronic product','ELECTRONIC','each',100,40);
INSERT INTO public.stock(product_id,warehouse_id,quantity)
VALUES('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002',10);
INSERT INTO public.wallets_(name) VALUES('Test wallet');
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  inv uuid; method text; op uuid; payments jsonb; cash_amount numeric;
  wh constant uuid := '10000000-0000-4000-8000-000000000002';
  prod constant uuid := '10000000-0000-4000-8000-000000000003';
  items jsonb := jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,
    'unit_price_yer',100,'price_tier','price','warehouse_id',wh,'unit_name','each'));
  wallet uuid; wallet_code text;
BEGIN
  SELECT w.id,a.code INTO STRICT wallet,wallet_code FROM public.wallets_ w
  JOIN public.accounts a ON a.id=w.account_id WHERE w.name='Test wallet';
  FOREACH method IN ARRAY ARRAY['credit','آجل','cash','نقدي YER','سعودي SAR'] LOOP
    BEGIN
      PERFORM public.save_sale_draft(NULL,NULL,'Walk-in',wh,'YER',1,method,false,120,0,0,'',items,NULL,false,NULL,NULL);
      RAISE EXCEPTION 'Excess without a valid payment method unexpectedly accepted: %',method;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM NOT LIKE 'المبلغ المدفوع أكبر من إجمالي الفاتورة%' THEN RAISE; END IF;
    END;
  END LOOP;
  FOREACH method IN ARRAY ARRAY['Test wallet','mixed','card'] LOOP
    inv := public.save_sale_draft(NULL,NULL,'Walk-in',wh,'YER',1,method,false,120,0,0,'',items,NULL,false,NULL,NULL);
    op := gen_random_uuid();
    cash_amount := CASE WHEN method='mixed' THEN 50 ELSE 0 END;
    IF method='card' THEN
      PERFORM public.post_sale_offline(inv,op);
    ELSE
      payments := jsonb_build_array(jsonb_build_object('payment_method','Test wallet','wallet_id',wallet,'amount',120-cash_amount));
      IF cash_amount>0 THEN
        payments := payments || jsonb_build_array(jsonb_build_object('payment_method','cash','amount',cash_amount));
        BEGIN
          PERFORM public.post_sale_offline(inv,op);
          RAISE EXCEPTION 'Direct mixed posting unexpectedly accepted';
        EXCEPTION WHEN OTHERS THEN
          IF SQLERRM NOT LIKE 'أكمل توزيع الدفعات%' THEN RAISE; END IF;
        END;
        BEGIN
          PERFORM public.post_sale_with_payments(inv,'[{"payment_method":"cash","amount":119}]',op);
          RAISE EXCEPTION 'Mismatched total accepted';
        EXCEPTION WHEN OTHERS THEN
          IF SQLERRM NOT LIKE 'مجموع الدفعات%' THEN RAISE; END IF;
        END;
      END IF;
      PERFORM public.post_sale_with_payments(inv,payments,op);
      PERFORM public.post_sale_with_payments(inv,payments,gen_random_uuid());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.sales_invoices WHERE id=inv AND status='posted' AND total_yer=100 AND paid_amount=120)
       OR (SELECT coalesce(sum(amount),0) FROM public.cash_transactions WHERE source_id=inv)<>120
       OR (SELECT coalesce(sum(amount),0) FROM public.cash_transactions WHERE source_id=inv AND affects_drawer)<>cash_amount
       OR NOT EXISTS (SELECT 1 FROM public.general_ledger WHERE source_key=inv AND account_code='4100' AND credit=20)
       OR NOT EXISTS (SELECT 1 FROM public.general_ledger WHERE source_key=inv
         AND account_code=CASE WHEN method='card' THEN '1100' ELSE wallet_code END AND debit=120-cash_amount)
       OR NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE source_id=inv AND total_debit_base=160 AND total_credit_base=160) THEN
      RAISE EXCEPTION 'Incorrect sale or journal for %',method;
    END IF;
  END LOOP;
  IF (SELECT quantity FROM public.stock WHERE product_id=prod AND warehouse_id=wh)<>7 THEN
    RAISE EXCEPTION 'Duplicate stock deduction';
  END IF;
END $$;
ROLLBACK;

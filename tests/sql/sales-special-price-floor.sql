BEGIN;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE
  product uuid := '10000000-0000-4000-8000-000000000003';
  warehouse uuid := '10000000-0000-4000-8000-000000000002';
  items jsonb;
  draft uuid;
BEGIN
  UPDATE public.products SET price_special=80 WHERE id=product;
  items := jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'unit_price_yer',959,'unit_name','درزن'));
  BEGIN
    PERFORM public.save_sale_draft(NULL,NULL,'Price floor',warehouse,'YER',1,'نقدي',true,0,0,0,'',items,NULL,false,NULL,NULL);
    RAISE EXCEPTION 'below-special price was accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'سعر الصنف أقل من سعر الخاص' THEN RAISE; END IF;
  END;
  items := jsonb_set(items,'{0,unit_price_yer}','960');
  draft := public.save_sale_draft(NULL,NULL,'Price floor',warehouse,'YER',1,'نقدي',true,0,0,0,'',items,NULL,false,NULL,NULL);
  IF NOT EXISTS(SELECT 1 FROM public.sales_invoices WHERE id=draft AND status='draft' AND total_yer=960)
    THEN RAISE EXCEPTION 'sale at the pack price floor failed'; END IF;
END $$;
ROLLBACK;

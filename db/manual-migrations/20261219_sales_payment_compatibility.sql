-- Manually applied to Supabase project lewfrrzbhwhpsuuhtdow on 2026-12-19 (operator report).
-- This records the SQL supplied by the operator; it is outside the Drizzle migration journal.
-- It targets the fn_generate_sales_journal baseline and is an alternative to the 0053–0055
-- sales payment changes on that deployment. Do not apply it after those migrations.
-- Excess payment in this script is limited to drawer cash. Electronic/split excess is not enabled.
-- For a different baseline, review the deployed definitions, permissions and journal behavior first.

DO $migration$
DECLARE
  target regprocedure;
  def text;
  src text;
  body_md5 text;
  old_cap text := $oldcap$IF _paid_amount * _rate_to_yer > greatest(0, subtotal-coalesce(_discount_yer,0)+coalesce(_tax_yer,0)) THEN$oldcap$;
  new_cap text := $newcap$IF NOT (coalesce(_affects_drawer,false) AND (coalesce(_payment_method,'')='cash' OR position('نقدي' IN coalesce(_payment_method,''))>0 OR coalesce(_payment_method,'') LIKE 'سعودي%')) AND _paid_amount * _rate_to_yer > greatest(0, subtotal-coalesce(_discount_yer,0)+coalesce(_tax_yer,0)) THEN$newcap$;
  old_cash_account text := $oldcash$public.fn_mapped_account(CASE WHEN pa.payment_method = 'cash' THEN 'cash' ELSE 'bank' END)$oldcash$;
  new_cash_account text := $newcash$public.fn_mapped_account(CASE WHEN pa.payment_method = 'cash' OR position('نقدي' IN coalesce(pa.payment_method, '')) > 0 OR pa.payment_method LIKE 'سعودي%' THEN 'cash' ELSE 'bank' END)$newcash$;
  payment_ddl text := $ddl$
CREATE OR REPLACE FUNCTION public.post_sale_with_payments(_id uuid,_payments jsonb,_operation_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE
  inv public.sales_invoices;
  p jsonb;
  pm text;
  amt numeric;
  wid uuid;
  collected numeric := 0;
  drawer boolean := false;
  is_drawer_payment boolean;
BEGIN
  -- compatible allocation validation v1
  IF _operation_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.offline_operation_receipts WHERE operation_id=_operation_id
  ) THEN
    RETURN;
  END IF;
  SELECT * INTO inv FROM public.sales_invoices WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الفاتورة غير موجودة'; END IF;
  IF inv.status='posted' THEN RETURN; END IF;
  IF inv.status<>'draft' THEN RAISE EXCEPTION 'الفاتورة ليست مسودة'; END IF;
  IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR jsonb_array_length(_payments)=0 THEN
    RAISE EXCEPTION 'تحقق من المدفوعات';
  END IF;

  DELETE FROM public.payment_allocations
  WHERE invoice_id=_id AND allocation_type='sales_payment';

  FOR p IN SELECT value FROM jsonb_array_elements(_payments) LOOP
    amt := round((p->>'amount')::numeric,4);
    pm := nullif(btrim(coalesce(p->>'payment_method',p->>'method','')),'');
    wid := nullif(p->>'wallet_id','')::uuid;
    IF amt IS NULL OR NOT (amt>0 AND amt<'Infinity'::numeric)
       OR pm IS NULL OR pm IN ('mixed','credit','آجل') THEN
      RAISE EXCEPTION 'تحقق من المدفوعات';
    END IF;

    is_drawer_payment := pm='cash' OR position('نقدي' IN pm)>0 OR pm LIKE 'سعودي%';
    IF is_drawer_payment THEN
      IF wid IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن ربط الدفع النقدي بمحفظة'; END IF;
      drawer := true;
    ELSIF wid IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.wallets_ WHERE id=wid AND name=pm AND is_active) THEN
        RAISE EXCEPTION 'المحفظة غير متاحة لطريقة الدفع';
      END IF;
    ELSE
      SELECT id INTO wid FROM public.wallets_ WHERE name=pm AND is_active LIMIT 1;
      IF wid IS NULL AND EXISTS (SELECT 1 FROM public.wallets_ WHERE name=pm) THEN
        RAISE EXCEPTION 'المحفظة غير نشطة';
      END IF;
    END IF;

    collected := collected + amt;
    INSERT INTO public.payment_allocations(voucher_id,invoice_id,amount,payment_method,wallet_id,allocation_type)
      VALUES(NULL,_id,amt,pm,wid,'sales_payment');
  END LOOP;

  IF collected <> inv.paid_amount THEN
    RAISE EXCEPTION 'مجموع الدفعات لا يطابق المبلغ المستلم';
  END IF;
  UPDATE public.sales_invoices SET affects_drawer=drawer WHERE id=_id;
  PERFORM public.post_sale_offline(_id,coalesce(_operation_id,gen_random_uuid()));
  IF NOT EXISTS (SELECT 1 FROM public.sales_invoices WHERE id=_id AND status='posted') THEN
    RAISE EXCEPTION 'لم يتم ترحيل الفاتورة';
  END IF;

  DELETE FROM public.cash_transactions WHERE source_type='sale' AND source_id=_id;
  INSERT INTO public.cash_transactions(source_type,source_id,currency_code,amount,rate_to_yer,payment_method,affects_drawer,created_by)
    SELECT 'sale',_id,inv.currency_code,sum(pa.amount),inv.exchange_rate_to_yer,pa.payment_method,
      (pa.payment_method='cash' OR position('نقدي' IN coalesce(pa.payment_method,''))>0 OR pa.payment_method LIKE 'سعودي%'),auth.uid()
    FROM public.payment_allocations pa
    WHERE pa.invoice_id=_id AND pa.allocation_type='sales_payment'
    GROUP BY pa.payment_method;

  IF _operation_id IS NOT NULL THEN
    INSERT INTO public.offline_operation_receipts(operation_id,operation_kind,user_id)
      VALUES(_operation_id,'post_sale_with_payments',auth.uid())
      ON CONFLICT(operation_id) DO NOTHING;
  END IF;
END
$function$
$ddl$;
BEGIN
  target := to_regprocedure('public.save_sale_draft(uuid,uuid,text,uuid,text,numeric,text,boolean,numeric,numeric,numeric,text,jsonb,date,boolean,text,text)');
  IF target IS NULL THEN RAISE EXCEPTION 'Expected save_sale_draft function is missing'; END IF;
  SELECT pg_get_functiondef(target), md5(prosrc) INTO def, body_md5 FROM pg_proc WHERE oid=target;
  IF position(new_cap IN def)=0 THEN
    IF body_md5 <> '35b6f93ca767065df8745d83e12f8154' OR position(old_cap IN def)=0 THEN
      RAISE EXCEPTION 'save_sale_draft changed since compatibility review; inspect before applying';
    END IF;
    EXECUTE replace(def,old_cap,new_cap);
  END IF;

  target := to_regprocedure('public.post_sale(uuid)');
  IF target IS NULL THEN RAISE EXCEPTION 'Expected post_sale function is missing'; END IF;
  SELECT pg_get_functiondef(target), md5(prosrc) INTO def, body_md5 FROM pg_proc WHERE oid=target;
  IF position('-- payment allocation integrity v1' IN def)=0 THEN
    IF body_md5 <> '91c7fae860a1c04f20024c6c7e2f2cac'
       OR position('IF inv.paid_amount > 0 AND inv.affects_drawer THEN' IN def)=0
       OR position('inv.payment_method, true, auth.uid()' IN def)=0 THEN
      RAISE EXCEPTION 'post_sale changed since compatibility review; inspect before applying';
    END IF;
    def := replace(def,'IF inv.paid_amount > 0 AND inv.affects_drawer THEN',
      $patch$-- payment allocation integrity v1
  IF inv.payment_method='mixed' AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations WHERE invoice_id=inv.id AND allocation_type='sales_payment'
  ) THEN RAISE EXCEPTION 'أكمل توزيع الدفعات قبل الترحيل'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.payment_allocations
    WHERE invoice_id=inv.id AND allocation_type='sales_payment'
    GROUP BY invoice_id HAVING sum(amount) IS DISTINCT FROM inv.paid_amount
  ) THEN RAISE EXCEPTION 'مجموع الدفعات لا يطابق المبلغ المستلم'; END IF;
  IF inv.paid_amount > 0 AND inv.affects_drawer AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations WHERE invoice_id=inv.id AND allocation_type='sales_payment'
  ) THEN$patch$);
    def := replace(def,'inv.payment_method, true, auth.uid()','inv.payment_method, inv.affects_drawer, auth.uid()');
    EXECUTE def;
  END IF;

  target := to_regprocedure('public.fn_generate_sales_journal(uuid)');
  IF target IS NULL THEN RAISE EXCEPTION 'Expected fn_generate_sales_journal function is missing'; END IF;
  SELECT pg_get_functiondef(target), prosrc, md5(prosrc) INTO def, src, body_md5 FROM pg_proc WHERE oid=target;
  IF position(new_cash_account IN def)=0 THEN
    IF body_md5 <> '3639cfacef2a621887ba46dff7fd81dc' OR position(old_cash_account IN def)=0 THEN
      RAISE EXCEPTION 'fn_generate_sales_journal changed since compatibility review; inspect before applying';
    END IF;
    EXECUTE replace(def,old_cash_account,new_cash_account);
  END IF;

  target := to_regprocedure('public.post_sale_with_payments(uuid,jsonb,uuid)');
  IF target IS NULL THEN RAISE EXCEPTION 'Expected post_sale_with_payments function is missing'; END IF;
  SELECT prosrc, md5(prosrc) INTO src, body_md5 FROM pg_proc WHERE oid=target;
  IF position('compatible allocation validation v1' IN src)=0 THEN
    IF body_md5 <> 'f2f9475b5f1828a23a092c14285ed7e0' THEN
      RAISE EXCEPTION 'post_sale_with_payments changed since compatibility review; inspect before applying';
    END IF;
    EXECUTE payment_ddl;
  END IF;

  EXECUTE 'REVOKE ALL ON FUNCTION public.post_sale_with_payments(uuid,jsonb,uuid) FROM PUBLIC, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.post_sale_with_payments(uuid,jsonb,uuid) TO authenticated';
END;
$migration$;

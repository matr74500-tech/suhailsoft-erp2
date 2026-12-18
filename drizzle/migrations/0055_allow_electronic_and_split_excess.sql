-- Requires 0054 and the wallet/allocation schema (db/migrations/001 and 002).
-- Validate allocations before posting, so stock, cash and journal commit together.
-- Refuse to replace a payment implementation or helper customized by the deployment.
DO $guard$
DECLARE
  target regprocedure;
  body_hash text;
BEGIN
  target := to_regprocedure('public.post_sale_with_payments(uuid,jsonb,uuid)');
  IF target IS NOT NULL THEN
    SELECT md5(prosrc) INTO body_hash FROM pg_proc WHERE oid=target;
    IF body_hash NOT IN ('3cdbfa0c61003f9ff8099df6be167b32', 'b6f5ccab9b4cbe19590f734569966b14') THEN
      RAISE EXCEPTION 'Review the deployed post_sale_with_payments before applying 0055';
    END IF;
  END IF;
  target := to_regprocedure('public.sale_payment_journal_debits(uuid,text,boolean,numeric,numeric)');
  IF target IS NOT NULL THEN
    SELECT md5(prosrc) INTO body_hash FROM pg_proc WHERE oid=target;
    IF body_hash <> 'e91c1502e7a0286f90557cad138f5e61' THEN
      RAISE EXCEPTION 'Review the deployed sale_payment_journal_debits before applying 0055';
    END IF;
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.post_sale_with_payments(_id uuid,_payments jsonb,_operation_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv public.sales_invoices; p jsonb; pm text; amt numeric; wid uuid; collected numeric := 0; drawer boolean := false;
BEGIN
  IF NOT public.employee_can(auth.uid(),'pages','sales')
     OR NOT public.employee_can(auth.uid(),'actions','sales.post')
     OR NOT public.employee_can(auth.uid(),'fields','quantity') THEN
    RAISE EXCEPTION 'غير مصرح بترحيل فاتورة البيع';
  END IF;
  SELECT * INTO inv FROM public.sales_invoices WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الفاتورة غير موجودة'; END IF;
  IF inv.status='posted' THEN RETURN; END IF;
  IF inv.status<>'draft' THEN RAISE EXCEPTION 'الفاتورة ليست مسودة'; END IF;
  IF EXISTS (SELECT 1 FROM public.offline_operation_receipts WHERE operation_id=_operation_id) THEN
    RAISE EXCEPTION 'معرف العملية مستخدم سابقًا';
  END IF;
  IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'تحقق من المدفوعات'; END IF;
  IF jsonb_array_length(_payments)=0 THEN RAISE EXCEPTION 'تحقق من المدفوعات'; END IF;
  DELETE FROM public.payment_allocations WHERE invoice_id=_id AND allocation_type='sales_payment';
  FOR p IN SELECT value FROM jsonb_array_elements(_payments) LOOP
    amt := round((p->>'amount')::numeric,4);
    pm := nullif(btrim(coalesce(p->>'payment_method',p->>'method','')),'');
    wid := nullif(p->>'wallet_id','')::uuid;
    IF amt IS NULL OR NOT (amt>0 AND amt<'Infinity'::numeric) OR pm IS NULL OR pm IN ('mixed','credit','آجل') THEN
      RAISE EXCEPTION 'تحقق من المدفوعات';
    END IF;
    IF pm='cash' THEN
      IF wid IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن ربط الدفع النقدي بمحفظة'; END IF;
      drawer := true;
    ELSIF wid IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.wallets_ WHERE id=wid AND name=pm AND is_active) THEN
        RAISE EXCEPTION 'المحفظة غير متاحة لطريقة الدفع';
      END IF;
    ELSE
      SELECT id INTO wid FROM public.wallets_ WHERE name=pm AND is_active;
      IF wid IS NULL AND EXISTS (SELECT 1 FROM public.wallets_ WHERE name=pm) THEN
        RAISE EXCEPTION 'المحفظة غير نشطة';
      END IF;
    END IF;
    collected := collected + amt;
    INSERT INTO public.payment_allocations(voucher_id,invoice_id,amount,payment_method,wallet_id,allocation_type)
      VALUES(NULL,_id,amt,pm,wid,'sales_payment');
  END LOOP;
  IF collected <> inv.paid_amount THEN RAISE EXCEPTION 'مجموع الدفعات لا يطابق المبلغ المستلم'; END IF;
  UPDATE public.sales_invoices SET affects_drawer=drawer WHERE id=_id;
  PERFORM public.post_sale_offline(_id,coalesce(_operation_id,gen_random_uuid()));
  IF NOT EXISTS (SELECT 1 FROM public.sales_invoices WHERE id=_id AND status='posted') THEN
    RAISE EXCEPTION 'لم يتم ترحيل الفاتورة';
  END IF;
  DELETE FROM public.cash_transactions WHERE source_type='sale' AND source_id=_id;
  INSERT INTO public.cash_transactions(source_type,source_id,currency_code,amount,rate_to_yer,payment_method,affects_drawer,created_by)
    SELECT 'sale',_id,inv.currency_code,sum(pa.amount),inv.exchange_rate_to_yer,pa.payment_method,pa.payment_method='cash',auth.uid()
    FROM public.payment_allocations pa WHERE pa.invoice_id=_id AND pa.allocation_type='sales_payment'
    GROUP BY pa.payment_method;
END $$;
REVOKE ALL ON FUNCTION public.post_sale_with_payments(uuid,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.post_sale_with_payments(uuid,jsonb,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.sale_payment_journal_debits(_id uuid,_method text,_drawer boolean,_paid numeric,_rate numeric)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT coalesce((
    SELECT jsonb_agg(jsonb_build_object('code',code,'dr',round(running*_rate,4)-round((running-amount)*_rate,4)))
    FROM (
      SELECT amount, sum(amount) OVER (ORDER BY pa.id ROWS UNBOUNDED PRECEDING) AS running,
        CASE WHEN pa.payment_method='cash' THEN '1000' ELSE coalesce(a.code,'1100') END AS code
      FROM public.payment_allocations pa
      LEFT JOIN public.wallets_ w ON w.id=pa.wallet_id AND w.is_active
      LEFT JOIN public.accounts a ON a.id=w.account_id
      WHERE pa.invoice_id=_id AND pa.allocation_type='sales_payment'
    ) allocations
  ),jsonb_build_array(jsonb_build_object('code',
      CASE WHEN _drawer THEN '1000' ELSE coalesce((
        SELECT a.code FROM public.wallets_ w JOIN public.accounts a ON a.id=w.account_id
        WHERE w.name=_method AND w.is_active
      ),'1100') END,'dr',_paid)));
$$;
REVOKE ALL ON FUNCTION public.sale_payment_journal_debits(uuid,text,boolean,numeric,numeric) FROM PUBLIC,anon,authenticated;

DO $migration$
DECLARE draft regprocedure; def text; patched text;
  old_rule text := $rule$IF NOT (_affects_drawer IS TRUE AND (coalesce(_payment_method, '') = 'cash' OR position('نقدي' IN coalesce(_payment_method, '')) > 0 OR _payment_method LIKE 'سعودي%')) AND _paid_amount$rule$;
  new_rule text := $rule$IF NOT (_affects_drawer IS TRUE AND (coalesce(_payment_method, '') = 'cash' OR position('نقدي' IN coalesce(_payment_method, '')) > 0 OR _payment_method LIKE 'سعودي%')) AND (coalesce(_payment_method,'') IN ('credit','آجل','','cash') OR position('نقدي' IN coalesce(_payment_method,''))>0 OR _payment_method LIKE 'سعودي%') AND _paid_amount$rule$;
BEGIN
  FOR draft IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace
    AND proname IN ('save_sale_draft','save_sale_draft_base')
  LOOP
    def := pg_get_functiondef(draft);
    IF position(old_rule IN def)>0 THEN
      EXECUTE replace(def,old_rule,new_rule);
    ELSIF position(new_rule IN def)=0 AND position('المبلغ المدفوع أكبر من إجمالي الفاتورة' IN def)>0 THEN
      RAISE EXCEPTION 'Apply 0054 and review the payment cap in %',draft;
    END IF;
  END LOOP;
  def := pg_get_functiondef('public.trg_journal_sale()'::regprocedure);
  IF position('public.sale_payment_journal_debits' IN def)=0 THEN
    patched := regexp_replace(def,
      $rx$jsonb_build_array\(\s*jsonb_build_object\('code',\s*'1000',\s*'dr',\s*paid\),$rx$,
      $sql$public.sale_payment_journal_debits(NEW.id,NEW.payment_method,NEW.affects_drawer,paid,NEW.exchange_rate_to_yer) || jsonb_build_array($sql$);
    IF patched=def OR position($sql$'4100'$sql$ IN def)=0 THEN
      RAISE EXCEPTION 'Review the deployed sales journal before applying 0055';
    END IF;
    EXECUTE patched;
  END IF;
  def := pg_get_functiondef('public.post_sale(uuid)'::regprocedure);
  IF position('0055 payment allocations' IN def)=0 THEN
    patched := replace(def, 'IF inv.paid_amount>0 AND inv.affects_drawer THEN',
       $sql$-- 0055 payment allocations
  IF inv.payment_method='mixed' AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations WHERE invoice_id=inv.id AND allocation_type='sales_payment'
  ) THEN RAISE EXCEPTION 'أكمل توزيع الدفعات قبل الترحيل'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.payment_allocations
    WHERE invoice_id=inv.id AND allocation_type='sales_payment'
    GROUP BY invoice_id HAVING sum(amount) IS DISTINCT FROM inv.paid_amount
  ) THEN RAISE EXCEPTION 'مجموع الدفعات لا يطابق المبلغ المستلم'; END IF;
  IF inv.paid_amount>0 AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations WHERE invoice_id=inv.id AND allocation_type='sales_payment'
  ) THEN$sql$);
    patched := replace(patched,'inv.payment_method,true,auth.uid()', 'inv.payment_method,inv.affects_drawer,auth.uid()');
    IF patched=def OR position('0055 payment allocations' IN patched)=0
       OR position('inv.payment_method,inv.affects_drawer,auth.uid()' IN patched)=0 THEN
      RAISE EXCEPTION 'Review the deployed posting function before applying 0055';
    END IF;
    EXECUTE patched;
  END IF;
END;
$migration$;

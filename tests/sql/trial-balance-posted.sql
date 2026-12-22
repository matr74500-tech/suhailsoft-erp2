BEGIN;
DO $$
DECLARE
  j uuid := gen_random_uuid();
  fy uuid;
  fp uuid;
  account uuid;
  offset_account uuid;
  before_debit numeric;
  before_balance numeric;
BEGIN
  SELECT fiscal_year_id,fiscal_period_id INTO STRICT fy,fp FROM public.journal_entries LIMIT 1;
  SELECT id INTO STRICT account FROM public.accounts WHERE NOT is_group AND account_type='asset' ORDER BY id LIMIT 1;
  SELECT id INTO STRICT offset_account FROM public.accounts WHERE NOT is_group AND id<>account ORDER BY id LIMIT 1;
  SELECT total_debit INTO STRICT before_debit FROM public.v_trial_balance WHERE account_id=account;
  SELECT balance INTO STRICT before_balance FROM public.trial_balances WHERE id=account;
  INSERT INTO public.journal_entries(id, fiscal_year_id, fiscal_period_id, entry_date, entry_type,
    description, status, currency_code)
  VALUES (j,fy,fp,current_date,'manual','Trial balance regression','draft','YER');
  INSERT INTO public.journal_lines(journal_entry_id,line_no,account_id,debit_base,credit_base)
  VALUES (j,1,account,123,0),(j,2,offset_account,0,123);
  IF (SELECT total_debit FROM public.v_trial_balance WHERE account_id=account) IS DISTINCT FROM before_debit
    OR (SELECT balance FROM public.trial_balances WHERE id=account) IS DISTINCT FROM before_balance THEN
    RAISE EXCEPTION 'A draft journal changed trial balance totals';
  END IF;
  UPDATE public.journal_entries SET status='posted' WHERE id=j;
  IF (SELECT total_debit FROM public.v_trial_balance WHERE account_id=account) IS DISTINCT FROM before_debit+123
    OR (SELECT balance FROM public.trial_balances WHERE id=account) IS DISTINCT FROM before_balance+123 THEN
    RAISE EXCEPTION 'Posted journal missing from trial balance totals';
  END IF;
END $$;
ROLLBACK;

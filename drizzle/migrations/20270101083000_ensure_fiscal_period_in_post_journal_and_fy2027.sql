-- Fix: "لا توجد فترة مالية مفتوحة بتاريخ ..." on sales/purchases/vouchers/returns posting.
-- Root cause:
--   1. Only FY2026 (2026-01-01..2026-12-31) existed in public.fiscal_years/fiscal_periods,
--      with no FY2027 periods covering 2027-01-01.
--   2. public.fn_post_journal did not invoke public.ensure_fiscal_period(p_entry_date)
--      (unlike public.auto_journal), causing postings in a new calendar year to fail.

CREATE OR REPLACE FUNCTION public.ensure_fiscal_period(_date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  y int := extract(year FROM _date)::int;
  fy uuid;
  m int;
  m_start date;
  m_end date;
BEGIN
  IF _date IS NULL THEN
    RETURN;
  END IF;

  -- Never recreate or reopen a period that already exists (closed or open).
  IF EXISTS (
    SELECT 1 FROM public.fiscal_periods WHERE _date BETWEEN start_date AND end_date
  ) THEN
    RETURN;
  END IF;

  SELECT id INTO fy
  FROM public.fiscal_years
  WHERE _date BETWEEN start_date AND end_date
  LIMIT 1;

  IF fy IS NULL THEN
    INSERT INTO public.fiscal_years (code, name, start_date, end_date, status, is_current)
    VALUES ('FY' || y, 'Fiscal Year ' || y, make_date(y, 1, 1), make_date(y, 12, 31), 'open', false)
    ON CONFLICT DO NOTHING
    RETURNING id INTO fy;

    IF fy IS NULL THEN
      SELECT id INTO fy
      FROM public.fiscal_years
      WHERE _date BETWEEN start_date AND end_date
      LIMIT 1;
    END IF;
  END IF;

  -- Never generate periods under a missing or closed fiscal year.
  IF fy IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.fiscal_years WHERE id = fy AND status = 'open'
  ) THEN
    RETURN;
  END IF;

  FOR m IN 1..12 LOOP
    m_start := make_date(y, m, 1);
    m_end := (m_start + interval '1 month - 1 day')::date;
    INSERT INTO public.fiscal_periods (fiscal_year_id, period_number, name, start_date, end_date, status)
    VALUES (fy, m, trim(to_char(m_start, 'Month')) || ' ' || y, m_start, m_end, 'open')
    ON CONFLICT (fiscal_year_id, period_number) DO NOTHING;
  END LOOP;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ensure_fiscal_period(date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_fiscal_period(date) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_post_journal(
  p_entry_type text,
  p_source_type text,
  p_source_id uuid,
  p_source_number text,
  p_description text,
  p_entry_date date,
  p_lines jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_key text := p_entry_type || ':' || p_source_type || ':' || p_source_id::text;
  v_entry uuid;
  v_fy uuid;
  v_fp uuid;
  l jsonb;
  n int := 0;
  v_d numeric;
  v_c numeric;
BEGIN
  SELECT id INTO v_entry FROM public.journal_entries WHERE idempotency_key = v_key;
  IF FOUND THEN RETURN v_entry; END IF;

  SELECT count(*) INTO n
  FROM jsonb_array_elements(p_lines) e
  WHERE coalesce((e->>'debit')::numeric, 0) <> 0
     OR coalesce((e->>'credit')::numeric, 0) <> 0;
  IF n < 2 THEN RETURN NULL; END IF;

  -- Auto-provision an open fiscal year & 12 monthly periods if none exists yet for p_entry_date.
  -- Existing closed years/periods are never reopened and will still raise below.
  PERFORM public.ensure_fiscal_period(p_entry_date);

  SELECT fy.id, fp.id INTO v_fy, v_fp
  FROM public.fiscal_years fy
  JOIN public.fiscal_periods fp ON fp.fiscal_year_id = fy.id
  WHERE fy.status = 'open'
    AND fp.status = 'open'
    AND p_entry_date BETWEEN fp.start_date AND fp.end_date
  LIMIT 1;

  IF v_fp IS NULL THEN
    RAISE EXCEPTION 'لا توجد فترة مالية مفتوحة بتاريخ %', p_entry_date;
  END IF;

  INSERT INTO public.journal_entries (
    fiscal_year_id, fiscal_period_id, entry_date, entry_type,
    source_type, source_id, source_number, description, status, currency_code, exchange_rate,
    total_debit_base, total_credit_base, total_debit_foreign, total_credit_foreign,
    idempotency_key, created_by
  )
  VALUES (
    v_fy, v_fp, p_entry_date, p_entry_type,
    p_source_type, p_source_id, p_source_number, p_description, 'draft', 'YER', 1,
    0, 0, 0, 0, v_key, auth.uid()
  )
  RETURNING id INTO v_entry;

  n := 0;
  FOR l IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_d := coalesce((l->>'debit')::numeric, 0);
    v_c := coalesce((l->>'credit')::numeric, 0);
    CONTINUE WHEN v_d = 0 AND v_c = 0;
    n := n + 1;
    INSERT INTO public.journal_lines (
      journal_entry_id, line_no, account_id, description, party_type, party_id,
      currency_code, exchange_rate, debit_foreign, credit_foreign, debit_base, credit_base
    )
    VALUES (
      v_entry, n, (l->>'account_id')::uuid, l->>'description',
      nullif(l->>'party_type', ''), nullif(l->>'party_id', '')::uuid,
      'YER', 1, v_d, v_c, v_d, v_c
    );
  END LOOP;

  UPDATE public.journal_entries SET status = 'posted', posted_by = auth.uid() WHERE id = v_entry;
  RETURN v_entry;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_post_journal(text, text, uuid, text, text, date, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_post_journal(text, text, uuid, text, text, date, jsonb) TO service_role;

-- Ensure current calendar year (2027) exists with all 12 open periods and is marked current.
SELECT public.ensure_fiscal_period(CURRENT_DATE);

UPDATE public.fiscal_years
SET is_current = (CURRENT_DATE BETWEEN start_date AND end_date)
WHERE is_current IS DISTINCT FROM (CURRENT_DATE BETWEEN start_date AND end_date)
  AND EXISTS (
    SELECT 1 FROM public.fiscal_years WHERE CURRENT_DATE BETWEEN start_date AND end_date
  );

NOTIFY pgrst, 'reload schema';

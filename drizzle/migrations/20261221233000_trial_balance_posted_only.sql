-- Preserve the original posted-only predicate. An unmatched LEFT JOIN must
-- not add draft line amounts to account balances.
CREATE OR REPLACE VIEW public.v_trial_balance WITH (security_invoker=true) AS
SELECT a.id AS account_id, a.code, a.name_ar, a.account_type,
  coalesce(sum(jl.debit_base) FILTER (WHERE je.id IS NOT NULL), 0) AS total_debit,
  coalesce(sum(jl.credit_base) FILTER (WHERE je.id IS NOT NULL), 0) AS total_credit,
  coalesce(sum(jl.debit_base - jl.credit_base) FILTER (WHERE je.id IS NOT NULL), 0) AS net_balance
FROM public.accounts a
LEFT JOIN public.journal_lines jl ON jl.account_id = a.id
LEFT JOIN public.journal_entries je ON je.id = jl.journal_entry_id AND je.status = 'posted'
GROUP BY a.id, a.code, a.name_ar, a.account_type;

CREATE OR REPLACE VIEW public.trial_balances WITH (security_invoker=true) AS
SELECT a.id, a.code, a.name_ar, a.account_type, current_date AS date,
  CASE WHEN a.account_type IN ('asset','expense')
    THEN coalesce(sum(jl.debit_base - jl.credit_base) FILTER (WHERE je.id IS NOT NULL), 0)
    ELSE coalesce(sum(jl.credit_base - jl.debit_base) FILTER (WHERE je.id IS NOT NULL), 0)
  END AS balance
FROM public.accounts a
LEFT JOIN public.journal_lines jl ON jl.account_id = a.id
LEFT JOIN public.journal_entries je ON je.id = jl.journal_entry_id AND je.status = 'posted'
WHERE a.is_group = false
GROUP BY a.id, a.code, a.name_ar, a.account_type;

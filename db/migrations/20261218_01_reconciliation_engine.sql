-- File 01: Reconciliation Engine
-- Applied after Step 0 verification (customer_legacy_entries confirmed, CHECKs already exist)

-- ============================================================
-- 1.1 — جدول النتائج + RLS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.reconciliation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_at timestamptz NOT NULL DEFAULT now(),
  scope text NOT NULL,
  discrepancies_count int NOT NULL DEFAULT 0,
  total_discrepancy_amount numeric(18,4) NOT NULL DEFAULT 0,
  details jsonb,
  run_by uuid,
  status text NOT NULL DEFAULT 'completed'
);
CREATE INDEX IF NOT EXISTS idx_reconciliation_runs_scope_time
  ON public.reconciliation_runs (scope, run_at DESC);
ALTER TABLE public.reconciliation_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read reconciliation_runs" ON public.reconciliation_runs;
CREATE POLICY "read reconciliation_runs"
  ON public.reconciliation_runs FOR SELECT TO authenticated
  USING (public.employee_can(auth.uid(), 'actions', 'reports.view'));

-- ============================================================
-- 1.2 — دوال القراءة (SECURITY INVOKER)
-- ============================================================

-- 1.2.a — reconcile_stock_balances
CREATE OR REPLACE FUNCTION public.reconcile_stock_balances(
  p_warehouse uuid DEFAULT NULL
) RETURNS TABLE(
  product_id uuid,
  product_name text,
  warehouse_id uuid,
  stored_quantity numeric,
  computed_quantity numeric,
  discrepancy numeric
) LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
BEGIN
  RETURN QUERY
  WITH stored AS (
    SELECT s.product_id, s.warehouse_id, s.quantity AS stored_q
    FROM public.stock s
    WHERE (p_warehouse IS NULL OR s.warehouse_id = p_warehouse)
  ),
  computed AS (
    SELECT sm.product_id, sm.warehouse_id,
           COALESCE(SUM(sm.quantity), 0) AS computed_q
    FROM public.stock_movements sm
    WHERE (p_warehouse IS NULL OR sm.warehouse_id = p_warehouse)
    GROUP BY sm.product_id, sm.warehouse_id
  )
  SELECT COALESCE(st.product_id, cp.product_id),
         p.name,
         COALESCE(st.warehouse_id, cp.warehouse_id),
         COALESCE(st.stored_q, 0),
         COALESCE(cp.computed_q, 0),
         COALESCE(st.stored_q, 0) - COALESCE(cp.computed_q, 0)
  FROM stored st
  FULL OUTER JOIN computed cp
    ON st.product_id = cp.product_id AND st.warehouse_id = cp.warehouse_id
  JOIN public.products p ON p.id = COALESCE(st.product_id, cp.product_id)
  WHERE ABS(COALESCE(st.stored_q,0) - COALESCE(cp.computed_q,0)) > 0.001;
END
$fn$;

-- 1.2.b — reconcile_customer_balances (مع BUG FIXs و customer_legacy_entries)
CREATE OR REPLACE FUNCTION public.reconcile_customer_balances()
RETURNS TABLE(
  customer_id uuid,
  customer_name text,
  stored_balance numeric,
  computed_balance numeric,
  discrepancy numeric
) LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
BEGIN
  RETURN QUERY
  WITH stored AS (
    SELECT c.id, c.name, c.balance_yer AS stored_b
    FROM public.customers c
  ),
  computed AS (
    SELECT c.id,
      -- BUG FIX 1: paid_amount subtracted
      COALESCE((
        SELECT SUM(GREATEST(0,
          si.total_yer
          - COALESCE(si.paid_amount, 0) * COALESCE(si.exchange_rate_to_yer, 1)
        ))
        FROM public.sales_invoices si
        WHERE si.customer_id = c.id AND si.status = 'posted'
      ), 0)
      -- Receipts (vouchers kind='receipt')
      - COALESCE((
        SELECT SUM(v.amount * COALESCE(v.exchange_rate_to_yer, 1))
        FROM public.vouchers v
        WHERE v.customer_id = c.id AND v.kind = 'receipt' AND v.status = 'posted'
      ), 0)
      -- BUG FIX 2: ONLY refund_kind='credit' reduces balance
      - COALESCE((
        SELECT SUM(sr.total_yer)
        FROM public.sales_returns sr
        WHERE sr.customer_id = c.id
          AND sr.status = 'posted'
          AND sr.refund_kind = 'credit'
      ), 0)
      -- NEW: customer_legacy_entries (double-entry: debit increases what customer owes)
      + COALESCE((
        SELECT SUM(cle.debit_yer - cle.credit_yer)
        FROM public.customer_legacy_entries cle
        WHERE cle.customer_id = c.id
      ), 0)
      AS computed_b
    FROM public.customers c
  )
  SELECT st.id, st.name, st.stored_b, cp.computed_b,
         st.stored_b - cp.computed_b
  FROM stored st
  JOIN computed cp ON st.id = cp.id
  WHERE ABS(st.stored_b - cp.computed_b) > 0.01;
END
$fn$;

-- 1.3 — _reconcile_run_internal
CREATE OR REPLACE FUNCTION public._reconcile_run_internal(p_scope text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_run_id uuid;
  v_discrepancies jsonb := '[]'::jsonb;
  v_count int := 0;
  v_total numeric := 0;
  r record;
BEGIN
  v_run_id := gen_random_uuid();
  IF p_scope IN ('all','stock') THEN
    FOR r IN SELECT * FROM public.reconcile_stock_balances() LOOP
      v_discrepancies := v_discrepancies || jsonb_build_object(
        'type','stock',
        'product_id',r.product_id,
        'product_name',r.product_name,
        'warehouse_id',r.warehouse_id,
        'stored',r.stored_quantity,
        'computed',r.computed_quantity,
        'discrepancy',r.discrepancy
      );
      v_count := v_count + 1;
      v_total := v_total + ABS(r.discrepancy);
    END LOOP;
  END IF;
  IF p_scope IN ('all','customer_balances') THEN
    FOR r IN SELECT * FROM public.reconcile_customer_balances() LOOP
      v_discrepancies := v_discrepancies || jsonb_build_object(
        'type','customer_balance',
        'customer_id',r.customer_id,
        'customer_name',r.customer_name,
        'stored',r.stored_balance,
        'computed',r.computed_balance,
        'discrepancy',r.discrepancy
      );
      v_count := v_count + 1;
      v_total := v_total + ABS(r.discrepancy);
    END LOOP;
  END IF;
  INSERT INTO public.reconciliation_runs
    (id, scope, discrepancies_count, total_discrepancy_amount, details, run_by)
  VALUES
    (v_run_id, p_scope, v_count, v_total, v_discrepancies, auth.uid());
  RETURN v_run_id;
END
$fn$;
REVOKE ALL ON FUNCTION public._reconcile_run_internal(text)
  FROM PUBLIC, anon, authenticated;

-- 1.4 — run_reconciliation (authenticated)
CREATE OR REPLACE FUNCTION public.run_reconciliation(p_scope text DEFAULT 'all')
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.employee_can(auth.uid(), 'pages', 'accounting')
    OR NOT public.employee_can(auth.uid(), 'actions', 'reports.view') THEN
    RAISE EXCEPTION 'غير مصرح بتشغيل المطابقة';
  END IF;
  RETURN public._reconcile_run_internal(p_scope);
END
$fn$;
REVOKE ALL ON FUNCTION public.run_reconciliation(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_reconciliation(text)
  TO authenticated;

-- 1.5 — run_reconciliation_scheduled (pg_cron)
CREATE OR REPLACE FUNCTION public.run_reconciliation_scheduled(p_scope text DEFAULT 'all')
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'run_reconciliation_scheduled allowed only for scheduler (current_user=%)', current_user;
  END IF;
  RETURN public._reconcile_run_internal(p_scope);
END
$fn$;
REVOKE ALL ON FUNCTION public.run_reconciliation_scheduled(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_reconciliation_scheduled(text)
  TO service_role;

-- 1.6 — pg_cron schedule (تعليق — لم يتم التفعيل بعد)
-- لاستخدامه لاحقاً: SELECT public.run_reconciliation_scheduled('all');
-- لتنشيط cron: CALL public.pg_cron.schedule('daily-reconciliation', '0 2 * * *',
--   $$ SELECT public.run_reconciliation_scheduled('all'); $$);
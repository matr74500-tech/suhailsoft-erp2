-- ============================================================================
-- Migration: 20270101062000_harden_categories_profiles_and_return_journal_cf
-- ============================================================================
-- Purpose:
--   1. Harden RLS on public.categories:
--      - Revoke table privileges from anon and drop "Allow anon insert/update on categories" (ALL / true)
--      - Drop "Allow authenticated insert/update on categories" (ALL / true)
--      - Replace "categories_select" (remove "OR true"; scope SELECT to authenticated users with consuming page permissions)
--      - Keep write/delete policies restricted to managers (pages: settings + actions: settings.manage)
--   2. Harden RLS on public.profiles:
--      - Revoke table privileges from anon
--      - Drop "staff read profiles" (SELECT / true)
--      - Restrict SELECT to own profile (id = auth.uid()) OR real admin role via public.has_role(..., 'admin')
--      - Enforce WITH CHECK (id = auth.uid()) on "own profile update"
--   3. Complete unit conversion_factor parity on return journals:
--      - Note: raw files supabase/migrations/20261217164704_journal_unit_cost_triggers.sql and
--        supabase/migrations/20261218150000_post_return_sale_conversion_factor.sql contain syntax errors
--        (\$\$, END $$_;, FAFlag, undefined prosrc) and an overloaded journal_unit_cost signature;
--        live post_sale, fn_generate_sales_journal, and post_return already support conversion_factor,
--        while fn_generate_return_journal omitted coalesce(ri.conversion_factor, 1).
--      - Fix public.fn_generate_return_journal(uuid) to multiply ri.quantity * coalesce(ri.conversion_factor, 1) * coalesce(p.cost, 0).
--
-- ============================================================================
-- SNAPSHOT OF PREVIOUS POLICIES & FUNCTION BEFORE THIS MIGRATION:
-- ============================================================================
-- [public.categories old policies]
--   - "Allow anon insert/update on categories"   | ALL    | roles={anon}          | qual=true | with_check=true
--   - "Allow authenticated insert/update on categories" | ALL | roles={authenticated} | qual=true | with_check=true
--   - "categories_select"                        | SELECT | roles={authenticated} | qual=((employee_can((SELECT auth.uid()), 'pages', 'settings') AND employee_can((SELECT auth.uid()), 'actions', 'settings.manage')) OR true)
--   - "managers write categories_ins"            | INSERT | roles={authenticated} | with_check=(employee_can((SELECT auth.uid()), 'pages', 'settings') AND employee_can((SELECT auth.uid()), 'actions', 'settings.manage'))
--   - "managers write categories_upd"            | UPDATE | roles={authenticated} | qual & with_check = (employee_can(..., 'pages', 'settings') AND employee_can(..., 'actions', 'settings.manage'))
--   - "managers write categories_del"            | DELETE | roles={authenticated} | qual=(employee_can(..., 'pages', 'settings') AND employee_can(..., 'actions', 'settings.manage'))
--
-- [public.profiles old policies]
--   - "staff read profiles"                      | SELECT | roles={authenticated} | qual=true
--   - "own profile update"                       | UPDATE | roles={authenticated} | qual=(id = (SELECT auth.uid() AS uid)) | with_check=null
--
-- [public.fn_generate_return_journal(uuid) old cost query]
--   SELECT coalesce(round(sum(ri.quantity * coalesce(p.cost, 0)), 4), 0) INTO v_cost
--   FROM public.sales_return_items ri JOIN public.products p ON p.id = ri.product_id
--   WHERE ri.return_id = p_return_id AND ri.disposition IN ('restock', 'supplier_return');
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Harden public.categories
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.categories FROM anon;

DROP POLICY IF EXISTS "Allow anon insert/update on categories" ON public.categories;
DROP POLICY IF EXISTS "Allow authenticated insert/update on categories" ON public.categories;
DROP POLICY IF EXISTS "categories_select" ON public.categories;

CREATE POLICY "categories_select" ON public.categories
  FOR SELECT TO authenticated
  USING (
    public.employee_can((SELECT auth.uid()), 'pages', 'sales') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'inventory') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'purchases') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'returns') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'stocktake') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'prices') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'catalog') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'alerts') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'labels') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'reorders') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'settings') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'dashboard') OR
    public.employee_can((SELECT auth.uid()), 'pages', 'reports')
  );

COMMENT ON POLICY "categories_select" ON public.categories IS
  'القراءة مقيدة على المستخدمين المصادقين الذين يملكون صلاحية إحدى صفحات التشغيل المستهلكة للفئات، والكتابة للمديرين فقط.';

-- Re-assert manager-only write policies cleanly
DROP POLICY IF EXISTS "managers write categories_ins" ON public.categories;
CREATE POLICY "managers write categories_ins" ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (
    public.employee_can((SELECT auth.uid()), 'pages', 'settings')
    AND public.employee_can((SELECT auth.uid()), 'actions', 'settings.manage')
  );

DROP POLICY IF EXISTS "managers write categories_upd" ON public.categories;
CREATE POLICY "managers write categories_upd" ON public.categories
  FOR UPDATE TO authenticated
  USING (
    public.employee_can((SELECT auth.uid()), 'pages', 'settings')
    AND public.employee_can((SELECT auth.uid()), 'actions', 'settings.manage')
  )
  WITH CHECK (
    public.employee_can((SELECT auth.uid()), 'pages', 'settings')
    AND public.employee_can((SELECT auth.uid()), 'actions', 'settings.manage')
  );

DROP POLICY IF EXISTS "managers write categories_del" ON public.categories;
CREATE POLICY "managers write categories_del" ON public.categories
  FOR DELETE TO authenticated
  USING (
    public.employee_can((SELECT auth.uid()), 'pages', 'settings')
    AND public.employee_can((SELECT auth.uid()), 'actions', 'settings.manage')
  );

-- ----------------------------------------------------------------------------
-- 2. Harden public.profiles (self read + admin read via user_roles)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.profiles FROM anon;

DROP POLICY IF EXISTS "staff read profiles" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;

CREATE POLICY "profiles_select_self_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
  );

COMMENT ON POLICY "profiles_select_self_or_admin" ON public.profiles IS
  'يقرأ المستخدم ملفه الشخصي فقط (auth.uid() = id)، ويُسمح للمدير فقط بقراءة بقية الملفات عبر الدور الفعلي في user_roles.';

DROP POLICY IF EXISTS "own profile update" ON public.profiles;
CREATE POLICY "own profile update" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 3. Fix conversion_factor parity in public.fn_generate_return_journal(uuid)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_generate_return_journal(p_return_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r public.sales_returns;
  v_total numeric;
  v_cost numeric;
  v_refund_acc uuid;
  v_lines jsonb;
BEGIN
  SELECT * INTO r FROM public.sales_returns WHERE id = p_return_id;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'المرتجع غير موجود';
  END IF;

  v_total := round(coalesce(r.total_yer, 0), 4);

  SELECT coalesce(round(sum(ri.quantity * coalesce(ri.conversion_factor, 1) * coalesce(p.cost, 0)), 4), 0)
  INTO v_cost
  FROM public.sales_return_items ri
  JOIN public.products p ON p.id = ri.product_id
  WHERE ri.return_id = p_return_id
    AND ri.disposition IN ('restock', 'supplier_return');

  IF r.refund_kind = 'credit' THEN
    v_refund_acc := public.fn_mapped_account('accounts_receivable');
  ELSE
    v_refund_acc := public.fn_mapped_account(CASE WHEN coalesce(r.affects_drawer, false) THEN 'cash' ELSE 'bank' END);
  END IF;

  v_lines := jsonb_build_array(
    jsonb_build_object('account_id', public.fn_mapped_account('sales_returns'), 'debit', v_total, 'credit', 0),
    jsonb_build_object(
      'account_id', v_refund_acc,
      'debit', 0,
      'credit', v_total,
      'party_type', CASE WHEN r.refund_kind = 'credit' AND r.customer_id IS NOT NULL THEN 'customer' END,
      'party_id', CASE WHEN r.refund_kind = 'credit' THEN r.customer_id END
    ),
    jsonb_build_object('account_id', public.fn_mapped_account('inventory'), 'debit', v_cost, 'credit', 0),
    jsonb_build_object('account_id', public.fn_mapped_account('cogs'), 'debit', 0, 'credit', v_cost)
  );

  RETURN public.fn_post_journal(
    'sales_return',
    'sales_return',
    r.id,
    coalesce(r.display_number, r.number::text),
    'قيد مرتجع مبيعات ' || coalesce(r.display_number, r.number::text, r.id::text),
    coalesce(r.document_date, r.posted_at::date, current_date),
    v_lines
  );
END
$function$;

COMMIT;

NOTIFY pgrst, 'reload schema';

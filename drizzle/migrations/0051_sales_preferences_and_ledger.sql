ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sale_warehouse_preference jsonb;
ALTER TABLE public.general_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read general ledger" ON public.general_ledger;
CREATE POLICY "read general ledger" ON public.general_ledger FOR SELECT TO authenticated
  USING ((select public.employee_can((select auth.uid()), 'pages', 'accounting')));

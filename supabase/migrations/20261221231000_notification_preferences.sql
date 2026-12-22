-- Preferences control the current user's notification list, not other staff accounts.
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('low_stock','overdue_customer','expiring_stock','sale_posted','payment_received','stock_received')),
  enabled boolean NOT NULL,
  PRIMARY KEY (user_id, kind)
);
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notification_preferences TO authenticated;
DROP POLICY IF EXISTS notification_preferences_own ON public.notification_preferences;
CREATE POLICY notification_preferences_own ON public.notification_preferences TO authenticated
  USING (user_id = (select auth.uid()) AND (
    public.employee_can((select auth.uid()),'pages','notifications')
    OR (public.has_role((select auth.uid()),'storekeeper') AND NOT EXISTS (
      SELECT 1 FROM public.employee_permissions WHERE user_id = (select auth.uid())
    ))
  ))
  WITH CHECK (user_id = (select auth.uid()) AND (
    public.employee_can((select auth.uid()),'pages','notifications')
    OR (public.has_role((select auth.uid()),'storekeeper') AND NOT EXISTS (
      SELECT 1 FROM public.employee_permissions WHERE user_id = (select auth.uid())
    ))
  ));

-- Collection is the value of posted receipt vouchers, independent of sales turnover.
CREATE OR REPLACE FUNCTION public.dashboard_receipt_collections(_from date, _to date)
RETURNS numeric LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  SELECT CASE WHEN public.employee_can(auth.uid(),'pages','cash') THEN
    coalesce(sum(amount * exchange_rate_to_yer),0) END
  FROM public.vouchers
  WHERE kind='receipt' AND status='posted' AND document_date BETWEEN _from AND _to;
$$;
REVOKE ALL ON FUNCTION public.dashboard_receipt_collections(date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_receipt_collections(date,date) TO authenticated;

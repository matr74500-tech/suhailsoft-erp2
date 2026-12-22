-- ============================================================================
-- migration 0058: تقييد سياسة القراءة (SELECT) على جدول units حسب الصفحات المستهلكة
-- ============================================================================
-- بديل آمن لجزء units في 0056_harden_rls_products_units.sql:
-- يزيل "OR true" من units_select دون كسر الكاشير أو شاشات التشغيل التي تقرأ
-- جدول units عبر useInventory()، مع الإبقاء على سياسات كتابة المديرين كما هي
-- (managers write units_ins / managers write units_upd / managers write units_del).
--
-- أسماء الصفحات الفعلية في public.employee_can و src/lib/permissions.ts:
--   sales, inventory, purchases, returns, stocktake, prices, settings, dashboard, reports
-- ============================================================================

DROP POLICY IF EXISTS "units_select" ON public.units;
CREATE POLICY "units_select" ON public.units
  FOR SELECT TO authenticated
  USING (
    public.employee_can((select auth.uid()), 'pages', 'sales') OR
    public.employee_can((select auth.uid()), 'pages', 'inventory') OR
    public.employee_can((select auth.uid()), 'pages', 'purchases') OR
    public.employee_can((select auth.uid()), 'pages', 'returns') OR
    public.employee_can((select auth.uid()), 'pages', 'stocktake') OR
    public.employee_can((select auth.uid()), 'pages', 'prices') OR
    public.employee_can((select auth.uid()), 'pages', 'settings') OR
    public.employee_can((select auth.uid()), 'pages', 'dashboard') OR
    public.employee_can((select auth.uid()), 'pages', 'reports')
  );

COMMENT ON POLICY "units_select" ON public.units IS
  'القراءة مقيدة على المستخدمين المصادقين الذين يملكون صلاحية أي صفحة تشغيل تستهلك الوحدات (مع الإبقاء على سياسات كتابة المديرين كما هي)';

-- ============================================================================
-- migration 0056: تشديد سياسات RLS على جدولي products و units
-- ============================================================================
-- الغرض: إزالة سياسات القراءة والكتابة المفتوحة (USING: true) واستبدالها
-- بسياسات مضبوطة عبر employee_can متسقة مع باقي جداول المشروع.
-- المرجع: AGENTS.md - "החשובה: תן הרשאות קריאה למוצרים דרך visible_products, לא ישירות מטבלת products"
-- ============================================================================

-- ------------------------------------------------------------
-- 1. جدول products: إزالة السياسات المفتوحة والكتابة غير المقيدة
-- ------------------------------------------------------------

-- إزالة سياسة السماح للمستخدم غير المصدق (anon) بكل العمليات على المنتجات
DROP POLICY IF EXISTS "Allow anon insert/update on products" ON public.products;

-- إزالة سياسة السماح لأي مستخدم مصدق بكل العمليات على المنتجات
DROP POLICY IF EXISTS "Allow authenticated insert/update on products" ON public.products;

-- استبدال سياسة القراءة المفتوحة بسياسة مقيدة حسب صلاحيات الصفحات
DROP POLICY IF EXISTS "read products" ON public.products;
CREATE POLICY "read products" ON public.products
  FOR SELECT TO authenticated
  USING (
    public.employee_can(auth.uid(), 'pages', 'sales') OR
    public.employee_can(auth.uid(), 'pages', 'inventory') OR
    public.employee_can(auth.uid(), 'pages', 'reports') OR
    public.employee_can(auth.uid(), 'pages', 'prices') OR
    public.employee_can(auth.uid(), 'pages', 'dashboard')
  );

-- ------------------------------------------------------------
-- 2. جدول units: إزالة OR true من سياسة القراءة
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "units_select" ON public.units;
CREATE POLICY "units_select" ON public.units
  FOR SELECT TO authenticated
  USING (
    public.employee_can(auth.uid(), 'pages', 'settings') AND
    public.employee_can(auth.uid(), 'actions', 'settings.manage')
  );

-- ------------------------------------------------------------
-- تعليقات توثيقية
-- ------------------------------------------------------------
COMMENT ON POLICY "read products" ON public.products IS
  'القراءة مقيدة على المستخدمين الذين لديهم صلاحية دخول صفحات: المبيعات، المخزون، التقارير، الأسعار، لوحة التحكم';
COMMENT ON POLICY "units_select" ON public.units IS
  'القراءة مقيدة على المستخدمين الذين لديهم صلاحية إدارة الإعدادات';

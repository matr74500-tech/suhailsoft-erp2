/**
 * Migration: 008_multi_branch_support.sql
 * إضافة دعم الفروع المتعددة (Multi-Branch Support)
 *
 * ينشئ جدول الفروع ويربط المستخدمين بالفروع عبر جدول profiles.
 * جميع الجداول الموجودة remain كما هي دون تعديل، مع إضافة branch_id
 * كحقل اختياري للجداول الرئيسية للسماح بتصفية البيانات حسب الفرع.
 */

-- جدول الفروع
CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  address text,
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- تفعيل RLS على جدول الفروع
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

-- سياسة قراءة الفروع: المستخدمون المصادقة يمكنهم قراءة الفروع النشطة، والمسؤولون يقرأون جميع الفروع
DO $$
BEGIN
  CREATE POLICY "read active branches" ON public.branches
    FOR SELECT TO authenticated
    USING (is_active OR public.has_role((select auth.uid()), 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- سياسة إدارة الفروع: فقط المسؤولون يمكنهم التعديل والحذف والإضافة
DO $$
BEGIN
  CREATE POLICY "admin manage branches" ON public.branches
    FOR ALL TO authenticated
    USING (public.has_role((select auth.uid()), 'admin'))
    WITH CHECK (public.has_role((select auth.uid()), 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- منح الصلاحيات للمستخدمين المصادقة والخدمة
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branches TO authenticated;
GRANT ALL ON public.branches TO service_role;

-- إضافة حقل branch_id إلى جدول profiles لربط كل مستخدم بفرع
DO $$
BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول sales_invoices لتصفية المبيعات حسب الفرع
DO $$
BEGIN
  ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول work_customers (العملاء)
DO $$
BEGIN
  ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول المنتجات
DO $$
BEGIN
  ALTER TABLE public.products ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول المخزون (stock)
DO $$
BEGIN
  ALTER TABLE public.stock ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول المستودعات (warehouses) لربط كل مستودع بفرع
DO $$
BEGIN
  ALTER TABLE public.warehouses ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول طلبات التوريد (reorder_requests)
DO $$
BEGIN
  ALTER TABLE public.reorder_requests ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إضافة حقل branch_id إلى جدول حركات المخزون (stock_movements)
DO $$
BEGIN
  ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- إنشاء فهرس على branch_id للاستعلامات السريعة
CREATE INDEX IF NOT EXISTS idx_sales_invoices_branch_id ON public.sales_invoices(branch_id);
CREATE INDEX IF NOT EXISTS idx_customers_branch_id ON public.customers(branch_id);
CREATE INDEX IF NOT EXISTS idx_products_branch_id ON public.products(branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_branch_id ON public.stock(branch_id);
CREATE INDEX IF NOT EXISTS idx_warehouses_branch_id ON public.warehouses(branch_id);
CREATE INDEX IF NOT EXISTS idx_reorder_requests_branch_id ON public.reorder_requests(branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_branch_id ON public.stock_movements(branch_id);
CREATE INDEX IF NOT EXISTS idx_profiles_branch_id ON public.profiles(branch_id);

-- إنشاء فرع افتراضي (الفرع الرئيسي) إذا لم يكن موجوداً
INSERT INTO public.branches (id, name, code, address, phone, is_active)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'الفرع الرئيسي',
  'MAIN',
  'العنوان الرئيسي',
  '',
  true
)
ON CONFLICT (code) DO NOTHING;

-- تحديث جميع السجلات الموجودة لربطها بالفرع الافتراضي (لضمان التوافق مع البيانات القديمة)
UPDATE public.profiles SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.sales_invoices SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.customers SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.products SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.stock SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.warehouses SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.reorder_requests SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.stock_movements SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;

-- إضافة تعليق على الجدول للتوثيق
COMMENT ON TABLE public.branches IS 'جدول الفروع المتعددة - يدعم فروع العمل المتعددة مع عزل البيانات بين الفروع';
COMMENT ON COLUMN public.branches.code IS 'رمز الفرع الفريد (مثال: MAIN, BR01, BR02)';
COMMENT ON COLUMN public.profiles.branch_id IS 'الفرع التابع له المستخدم';
COMMENT ON COLUMN public.sales_invoices.branch_id IS 'الفرع الذي تم إصدار الفاتورة منه';

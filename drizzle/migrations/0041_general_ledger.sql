-- ============================================================================
-- migration 0041: جدول general_ledger (متوافقة مع PostgreSQL 14)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.general_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_code text NOT NULL,
  debit numeric NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency_code text NOT NULL DEFAULT 'YER' REFERENCES public.currencies(code),
  exchange_rate numeric NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  source_table text NOT NULL,
  source_key uuid NOT NULL,
  description text NOT NULL,
  source_date timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- مؤشرات لأداء الاستعلامات
CREATE INDEX IF NOT EXISTS general_ledger_account_idx ON public.general_ledger (account_code);
CREATE INDEX IF NOT EXISTS general_ledger_source_idx ON public.general_ledger (source_table, source_key);
CREATE INDEX IF NOT EXISTS general_ledger_date_idx ON public.general_ledger (source_date DESC);
CREATE INDEX IF NOT EXISTS general_ledger_currency_idx ON public.general_ledger (currency_code);

-- تفعيل Row Level Security
ALTER TABLE public.general_ledger ENABLE ROW LEVEL SECURITY;

-- سياسة القراءة
DROP POLICY IF EXISTS "read general ledger" ON public.general_ledger;
CREATE POLICY "read general ledger"
  ON public.general_ledger
  FOR SELECT
  TO authenticated
  USING ((select public.employee_can((select auth.uid()), 'pages', 'accounting')));

-- سياسة الكتابة والإدارة
DROP POLICY IF EXISTS "manage general ledger" ON public.general_ledger;
CREATE POLICY "manage general ledger"
  ON public.general_ledger
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- تعليقات على الجدول والأعمدة
COMMENT ON TABLE public.general_ledger IS 'السجل المحاسبي العام - جميع القيود المالية الثنائية';
COMMENT ON COLUMN public.general_ledger.account_code IS 'كود الحساب من chart of accounts (e.g., 1000, 2000, 4000, 5000, 6000, 1100)';
COMMENT ON COLUMN public.general_ledger.debit IS 'المبلغ المدين (debit)';
COMMENT ON COLUMN public.general_ledger.credit IS 'المبلغ الدائن (credit)';
COMMENT ON COLUMN public.general_ledger.currency_code IS 'عملة الحركة (يرتبط بجدول currencies)';
COMMENT ON COLUMN public.general_ledger.exchange_rate IS 'معدل التحويل (1 = العملة الأساسية)';
COMMENT ON COLUMN public.general_ledger.source_table IS 'اسم جدول المصدر (sales_invoices, purchase_invoices, payments, stock_movements)';
COMMENT ON COLUMN public.general_ledger.source_key IS 'مفتاح المصدر (id) للربط مع السجل الأصلي';
COMMENT ON COLUMN public.general_ledger.description IS 'وصف الحركة';
COMMENT ON COLUMN public.general_ledger.source_date IS 'تاريخ الحركة';
COMMENT ON COLUMN public.general_ledger.created_by IS 'المستخدم الذي أنشأ القيد';
COMMENT ON COLUMN public.general_ledger.created_at IS 'وقت إنشاء القيد';

-- إدراج مبدئي آمن إذا كان الجدول فارغاً
INSERT INTO public.general_ledger (
  account_code,
  debit,
  credit,
  currency_code,
  exchange_rate,
  source_table,
  source_key,
  description,
  created_by
)
SELECT
  '1000'::text,
  0::numeric,
  0::numeric,
  'YER'::text,
  1::numeric,
  'system'::text,
  '00000000-0000-0000-0000-000000000000'::uuid,
  'بداية السجل'::text,
  NULL::uuid
WHERE NOT EXISTS (SELECT 1 FROM public.general_ledger LIMIT 1);

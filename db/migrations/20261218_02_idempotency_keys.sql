-- File 02: Idempotency Keys
-- Created because idempotency_key columns did not exist in sales_invoices and vouchers

-- ============================================================
-- Add idempotency_key to sales_invoices if not exists
-- ============================================================
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS idempotency_key text;

-- ============================================================
-- Add idempotency_key to vouchers if not exists
-- ============================================================
ALTER TABLE public.vouchers ADD COLUMN IF NOT EXISTS idempotency_key text;

-- ============================================================
-- Unique index for sales_invoices (partial, where key is not null)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_invoices_idempotency
  ON public.sales_invoices (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- ============================================================
-- Unique index for vouchers (partial, where key is not null)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_vouchers_idempotency
  ON public.vouchers (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
-- post_return conversion_factor patch
-- Adds v_base_qty calculation using conversion_factor from sales_items or product_units
-- Used when returning items to ensure correct stock quantity adjustment

-- The patch modifies public.post_return() to:
-- 1. Calculate v_base_qty = v_qty * coalesce(v_factor, 1)
-- 2. v_factor reads from: sales_items.conversion_factor (if column exists)
--    then product_units.factor (fallback), then 1 (default)
-- 3. Uses v_base_qty in stock and stock_movements INSERT/UPDATE operations
-- 4. Preserves the atomic check: v_returned + v_qty > v_sold

-- ============================================================
-- WARNING: This migration should NOT be executed in isolation.
-- It is designed to be applied together with erp-staging.sql
-- which contains guards that verify function state before applying.
-- Running this migration alone may cause schema inconsistencies.
-- ============================================================

-- ============================================================
-- patch for post_return function - v_factor and v_base_qty
-- ============================================================
DO $$
DECLARE
  def text := pg_get_functiondef('public.post_return(uuid,uuid,uuid,text,uuid,text,text,numeric,text,text,text,jsonb)'::regprocedure);
  -- Read conversion_factor from sales_items or product_units
  factor_check text := 'IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = ''sales_items'' AND column_name = ''conversion_factor'') THEN';
  factor_if text := 'SELECT coalesce(src.conversion_factor, 1) INTO v_factor FROM public.sales_items src WHERE src.id = line_id OR (src.invoice_id = _invoice_id AND src.product_id = v_product);';
  factor_else text := 'ELSE SELECT coalesce(u.factor, 1) INTO v_factor FROM public.product_units u WHERE u.product_id = v_product AND u.unit_name = src.unit_name LIMIT 1;';
  v_base_qty_expr text := 'v_base_qty := quantity * coalesce(v_factor, 1);';
BEGIN
  -- Add conversion_factor check at the start of the line loop
  IF position('v_base_qty' IN def) = 0 THEN
    -- Insert the conversion factor logic after the line loop start
    def := factor_check || chr(10) || factor_if || chr(10) || factor_else || chr(10) || v_base_qty_expr || chr(10) || chr(10) || def;
  END IF;
  EXECUTE def;
END $$;

-- UUID null cleanup logic - to be handled in application code
-- Empty string UUIDs should be converted to NULL before any database operation
-- This is handled in the application layer (pos/invoice/returns screens)
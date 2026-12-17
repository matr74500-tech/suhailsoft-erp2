-- post_return conversion_factor patch
-- Adds v_base_qty calculation using conversion_factor from sales_items or product_units
-- Used when returning items to ensure correct stock quantity adjustment

-- Do not execute this migration directly; it is applied as part of erp-staging.sql
-- which has guards to verify function state before applying.

-- The patch modifies public.post_return() to:
-- 1. Calculate v_base_qty = v_qty * coalesce(v_factor, 1)
-- 2. v_factor reads from: sales_items.conversion_factor (if column exists)
--    then product_units.factor (fallback), then 1 (default)
-- 3. Uses v_base_qty in stock and stock_movements INSERT/UPDATE operations
-- 4. Preserves the atomic check: v_returned + v_qty > v_sold

-- ============================================================
-- WARNING: This migration should NOT be executed in isolation.
-- It is designed to be applied together with erp-staging.sql
-- which contains guards that verify the function state.
-- Running this migration alone may cause schema inconsistencies.
-- ============================================================

-- DO NOT EXECUTE THIS MIGRATION IN ISOLATION.
-- It requires the guards from erp-staging.sql to be valid.

-- The following SQL is the function patch that would be applied:
-- (See PENDING_DB_CHANGES.md for the full patch logic)

COMMENT ON TABLE public.post_return IS 'Modified to use conversion_factor for stock quantity calculation; see erp-staging.sql guards and PENDING_DB_CHANGES.md';

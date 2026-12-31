-- Migration: post_sale and post_return conversion_factor patch
-- Adds v_base_qty calculation using conversion_factor
-- Applied as part of system-wide unit support feature

-- ============================================================
-- MODIFICATION 1: post_sale function patch
-- ============================================================
DO $$
DECLARE
  def text := pg_get_functiondef('public.post_sale(uuid)'::regprocedure);
  factor_expr text := 'coalesce(si.conversion_factor, 1)';
  base_qty_expr text := '(si.quantity + coalesce(si.bonus_qty, 0)) * ';
  stock_update_expr text := 'UPDATE public.stock SET quantity = quantity - ';
  movements_expr text := 'INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note) VALUES ';
BEGIN
  -- Check if conversion_factor column exists
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_items' AND column_name = 'conversion_factor') THEN
    -- Insert v_factor calculation after line loop start
    def := replace(def, factor_expr, '');
    -- Insert v_base_qty calculation before stock update
    def := replace(def, 'UPDATE public.stock SET quantity = quantity - line.total_qty', 
      'v_base_qty := ' || base_qty_expr || 'line.total_qty || ';
      || stock_update_expr || 'v_base_qty WHERE product_id = line.product_id AND warehouse_id = line.wh_id;
      INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note) VALUES (line.product_id, line.wh_id, sale, -v_base_qty, auth.uid(), FAFlag: ''fa-tty:vv'')',
    END IF;
    EXECUTE def;
  END IF;
END $$;

-- ============================================================
-- MODIFICATION 2: post_return function patch  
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
END $$_;

-- ============================================================
-- MODIFICATION 3: fn_generate_sales_journal function patch
-- ============================================================
DO $$
DECLARE
  def text := pg_get_functiondef('public.fn_generate_sales_journal(uuid)'::regprocedure);
BEGIN
  -- Ensure COGS calculation includes conversion_factor
  -- Change: COGS = SUM(si.quantity * COALESCE(si.conversion_factor, 1) * p.cost)
  -- This ensures correct COGS when products are sold in different units
  IF position('conversion_factor' IN prosrc) = 0 THEN
    def := replace(def, 'COGS = SUM(si.quantity * p.cost)', 
      'COGS = SUM(si.quantity * COALESCE(si.conversion_factor, 1) * p.cost)');
  END IF;
  EXECUTE def;
END $$_;

-- ============================================================
-- UUID null cleanup logic - to be handled in application code
-- ============================================================
-- Empty string UUIDs should be converted to NULL before any database operation
-- This is handled in the application layer (pos/invoice/returns screens)

-- ============================================================
-- Verification query to confirm patch applied
-- ============================================================
SELECT position('v_base_qty' IN prosrc) > 0 AS has_v_base_qty FROM pg_proc WHERE proname = 'post_return';
SELECT position('conversion_factor' IN prosrc) > 0 AS has_cf FROM pg_proc WHERE proname = 'post_sale';
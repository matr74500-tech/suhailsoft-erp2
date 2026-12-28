-- Migration: Create journal_unit_cost function and journal triggers
-- This migration creates the missing database elements required for return processing
-- and conversion factor tracking.

-- ============================================================
-- 1. CREATE journal_unit_cost FUNCTION
-- ============================================================
--
-- This function returns the unit cost for a given product and unit name,
-- checking first the sale_line_snapshots table (for returned items),
-- then falling back to the product cost.
--
-- Usage: SELECT * FROM public.journal_unit_cost(product_id, unit_name)
--
-- Returns: cost numeric
--=================================================================
CREATE OR REPLACE FUNCTION public.journal_unit_cost(
  p_product_id uuid,
  p_unit_name text DEFAULT NULL::text
) RETURNS TABLE(cost numeric) AS \$\$
BEGIN
  -- First check sale_line_snapshots for returned item cost
  RETURN QUERY
  SELECT sn.unit_cost
  FROM public.sale_line_snapshots sn
  WHERE sn.line_id = (
    SELECT si.id
    FROM public.sales_items si
    WHERE si.product_id = p_product_id
    AND si.unit_name = p_unit_name
    LIMIT 1
  )
  LIMIT 1;

  -- If no snapshot found, fall back to product cost
  IF NOT FOUND THEN
    RETURN QUERY
    SELECT coalesce(p.cost, 0)
    FROM public.products p
    WHERE p.id = p_product_id;
  END IF;
END
\$\$ LANGUAGE plpgsql STABLE;

-- ============================================================
-- 2. CREATE trg_journal_return TRIGGER
-- ============================================================
--
-- This trigger fires on sales_return_items inserts to properly
-- track stock adjustments with conversion factor support.
--=================================================================
CREATE OR REPLACE FUNCTION public.trg_journal_return()
RETURNS trigger AS \$\$
DECLARE
  v_factor numeric := 1;
  v_base_qty numeric;
BEGIN
  -- Check if conversion_factor column exists on sales_items
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_items' AND column_name = 'conversion_factor') THEN
    -- Read conversion_factor from the original sales item
    SELECT coalesce(si.conversion_factor, 1) INTO v_factor
    FROM public.sales_items si
    WHERE si.id = NEW.original_line_id OR si.id = NEW.return_id;
  ELSE
    -- Fallback to product_units factor
    SELECT coalesce(u.factor, 1) INTO v_factor
    FROM public.product_units u
    WHERE u.product_id = NEW.product_id
    AND u.unit_name = NEW.unit_name
    LIMIT 1;
  END IF;

  v_base_qty := NEW.quantity * coalesce(v_factor, 1);

  -- Insert stock movement for return_in
  INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
  VALUES (NEW.product_id, NEW.warehouse_id, 'return_in', v_base_qty, auth.uid(), 'مرتجع');

  -- Update stock quantity
  UPDATE public.stock SET quantity = quantity + v_base_qty, updated_at = now()
  WHERE product_id = NEW.product_id AND warehouse_id = NEW.warehouse_id;

  -- Handle scrap/supplier_return dispositions
  IF NEW.disposition = 'scrap' THEN
    UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
    WHERE product_id = NEW.product_id AND warehouse_id = NEW.warehouse_id;
    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
    VALUES (NEW.product_id, NEW.warehouse_id, 'return_out', -v_base_qty, auth.uid(), 'إتلاف مرتجع');
  ELSIF NEW.disposition = 'supplier_return' THEN
    UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
    WHERE product_id = NEW.product_id AND warehouse_id = NEW.warehouse_id;
    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
    VALUES (NEW.product_id, NEW.warehouse_id, 'return_out', -v_base_qty, auth.uid(), 'إرجاع للمورد');
  END IF;
END
\$\$ LANGUAGE plpgsql STABLE;

-- Apply the trigger on sales_return_items
CREATE TRIGGER trg_journal_return
AFTER INSERT ON public.sales_return_items
FOR EACH ROW EXECUTE PROCEDURE public.trg_journal_return();
--=================================================================
-- 3. CREATE trg_journal_supplier_return TRIGGER
-- ============================================================
--
-- This trigger handles supplier return stock adjustments
--=================================================================
CREATE OR REPLACE FUNCTION public.trg_journal_supplier_return()
RETURNS trigger AS \$\$
DECLARE
  v_factor numeric := 1;
  v_base_qty numeric;
BEGIN
  -- Check if conversion_factor column exists on sales_items
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_items' AND column_name = 'conversion_factor') THEN
    SELECT coalesce(si.conversion_factor, 1) INTO v_factor
    FROM public.sales_items si
    WHERE si.id = NEW.original_line_id;
  ELSE
    SELECT coalesce(u.factor, 1) INTO v_factor
    FROM public.product_units u
    WHERE u.product_id = NEW.product_id
    AND u.unit_name = NEW.unit_name
    LIMIT 1;
  END IF;

  v_base_qty := NEW.quantity * coalesce(v_factor, 1);

  -- Update stock quantity (reduce for supplier return)
  UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
  WHERE product_id = NEW.product_id AND warehouse_id = NEW.warehouse_id;

  -- Insert stock movement for supplier return out
  INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
  VALUES (NEW.product_id, NEW.warehouse_id, 'supplier_return_out', -v_base_qty, auth.uid(), 'إرجاع للمورد');
END
\$\$ LANGUAGE plpgsql STABLE;

-- Apply the trigger on supplier_return_items
CREATE TRIGGER trg_journal_supplier_return
AFTER INSERT ON public.supplier_return_items
FOR EACH ROW EXECUTE PROCEDURE public.trg_journal_supplier_return();
--=================================================================
-- 4. VERIFICATION: Confirm all elements created
-- ============================================================
SELECT 
  (SELECT count(*) FROM pg_proc WHERE proname = 'journal_unit_cost') AS journal_unit_cost_exists,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_journal_return') AS trg_journal_return_exists,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_journal_supplier_return') AS trg_journal_supplier_return_exists;

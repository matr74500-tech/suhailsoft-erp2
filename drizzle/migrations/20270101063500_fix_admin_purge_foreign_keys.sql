-- ============================================================================
-- Migration: 20270101063500_fix_admin_purge_foreign_keys
-- ============================================================================
-- Purpose:
--   Fix FK violations in public.admin_purge(_scope, _warehouse) across
--   'products', 'all', 'warehouse', and 'warehouse_remove' scopes so purging
--   accounts properly for newer child tables (sales_return_items,
--   supplier_return_items, payment_allocations, loyalty_ledger,
--   delivery_note_items, quotation_items, sales_order_items,
--   service_order_materials, purchase_order_items, etc.).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_purge(_scope text, _warehouse uuid DEFAULT NULL::uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'هذه العملية للمدير فقط';
  END IF;

  IF _scope IN ('warehouse', 'warehouse_remove') THEN
    IF _warehouse IS NULL THEN
      RAISE EXCEPTION 'اختر المستودع';
    END IF;

    IF _scope = 'warehouse_remove' AND (
      EXISTS (SELECT 1 FROM public.sales_invoices WHERE warehouse_id = _warehouse) OR
      EXISTS (SELECT 1 FROM public.sales_returns WHERE warehouse_id = _warehouse) OR
      EXISTS (SELECT 1 FROM public.supplier_returns WHERE warehouse_id = _warehouse) OR
      EXISTS (SELECT 1 FROM public.delivery_notes WHERE warehouse_id = _warehouse) OR
      EXISTS (SELECT 1 FROM public.quotations WHERE warehouse_id = _warehouse) OR
      EXISTS (SELECT 1 FROM public.sales_orders WHERE warehouse_id = _warehouse) OR
      EXISTS (SELECT 1 FROM public.service_order_materials WHERE warehouse_id = _warehouse)
    ) THEN
      RAISE EXCEPTION 'لا يمكن حذف مستودع مرتبط بفواتير أو مستندات محفوظة؛ احتفظ به للأرشفة المحاسبية';
    END IF;

    DELETE FROM public.purchase_order_items
    WHERE order_id IN (SELECT id FROM public.purchase_orders WHERE warehouse_id = _warehouse);
    DELETE FROM public.purchase_orders WHERE warehouse_id = _warehouse;
    DELETE FROM public.shelf_stock WHERE warehouse_id = _warehouse;
    DELETE FROM public.stock_minimums WHERE warehouse_id = _warehouse;
    DELETE FROM public.stock_movements WHERE warehouse_id = _warehouse;
    DELETE FROM public.reorder_requests WHERE warehouse_id = _warehouse;
    DELETE FROM public.purchase_items
    WHERE invoice_id IN (SELECT id FROM public.purchase_invoices WHERE warehouse_id = _warehouse);
    DELETE FROM public.purchase_invoices WHERE warehouse_id = _warehouse;
    DELETE FROM public.stock WHERE warehouse_id = _warehouse;

    IF _scope = 'warehouse_remove' THEN
      UPDATE public.products SET warehouse_id = NULL WHERE warehouse_id = _warehouse;
      DELETE FROM public.warehouses WHERE id = _warehouse;
    END IF;

  ELSIF _scope = 'movements' THEN
    DELETE FROM public.stock_movements WHERE id IS NOT NULL;

  ELSIF _scope = 'purchases' THEN
    DELETE FROM public.purchase_items WHERE id IS NOT NULL;
    DELETE FROM public.purchase_invoices WHERE id IS NOT NULL;

  ELSIF _scope = 'reorders' THEN
    DELETE FROM public.reorder_requests WHERE id IS NOT NULL;

  ELSIF _scope = 'backups' THEN
    DELETE FROM public.backups WHERE id IS NOT NULL;

  ELSIF _scope = 'stock' THEN
    DELETE FROM public.shelf_stock WHERE product_id IS NOT NULL;
    DELETE FROM public.reorder_requests WHERE id IS NOT NULL;
    DELETE FROM public.stock_movements WHERE id IS NOT NULL;
    DELETE FROM public.stock WHERE product_id IS NOT NULL;

  ELSIF _scope = 'products' THEN
    IF EXISTS (SELECT 1 FROM public.sales_items) THEN
      RAISE EXCEPTION 'توجد أصناف في فواتير بيع؛ اختر «كل البيانات» لحذف السجل المالي والأصناف معاً';
    END IF;
    IF EXISTS (SELECT 1 FROM public.sales_return_items)
       OR EXISTS (SELECT 1 FROM public.supplier_return_items) THEN
      RAISE EXCEPTION 'توجد أصناف في مرتجعات محفوظة؛ اختر «كل البيانات» لحذف السجل المالي والأصناف معاً';
    END IF;
    IF EXISTS (SELECT 1 FROM public.service_order_materials)
       OR EXISTS (SELECT 1 FROM public.delivery_note_items)
       OR EXISTS (SELECT 1 FROM public.sales_order_items)
       OR EXISTS (SELECT 1 FROM public.quotation_items) THEN
      RAISE EXCEPTION 'توجد أصناف مرتبطة بعروض أسعار أو أوامر/خدمات؛ اختر «كل البيانات» لحذفها معاً';
    END IF;

    DELETE FROM public.product_suppliers WHERE product_id IS NOT NULL;
    DELETE FROM public.product_free_prices WHERE product_id IS NOT NULL;
    DELETE FROM public.product_units WHERE product_id IS NOT NULL;
    DELETE FROM public.shelf_stock WHERE product_id IS NOT NULL;
    DELETE FROM public.stock_minimums WHERE product_id IS NOT NULL;
    DELETE FROM public.reorder_requests WHERE id IS NOT NULL;
    DELETE FROM public.stock_movements WHERE id IS NOT NULL;
    DELETE FROM public.purchase_order_items WHERE id IS NOT NULL;
    DELETE FROM public.purchase_orders WHERE id IS NOT NULL;
    DELETE FROM public.purchase_items WHERE id IS NOT NULL;
    DELETE FROM public.purchase_invoices WHERE id IS NOT NULL;
    DELETE FROM public.stock WHERE product_id IS NOT NULL;
    DELETE FROM public.products WHERE id IS NOT NULL;
    UPDATE public.categories SET next_seq = 1 WHERE id IS NOT NULL;

  ELSIF _scope = 'all' THEN
    -- 1. Loyalty, commissions, payment allocations & commercial companion documents
    DELETE FROM public.loyalty_draft_rewards WHERE invoice_id IS NOT NULL;
    DELETE FROM public.loyalty_ledger WHERE kind IS NOT NULL;
    DELETE FROM public.rep_commissions WHERE id IS NOT NULL;
    DELETE FROM public.payment_allocations WHERE id IS NOT NULL;
    DELETE FROM public.delivery_note_items WHERE id IS NOT NULL;
    DELETE FROM public.delivery_notes WHERE id IS NOT NULL;
    DELETE FROM public.quotation_items WHERE id IS NOT NULL;
    DELETE FROM public.quotations WHERE id IS NOT NULL;
    DELETE FROM public.sales_order_items WHERE id IS NOT NULL;
    DELETE FROM public.sales_orders WHERE id IS NOT NULL;
    DELETE FROM public.service_order_materials WHERE id IS NOT NULL;
    DELETE FROM public.service_order_operations WHERE id IS NOT NULL;
    DELETE FROM public.service_orders WHERE id IS NOT NULL;

    -- 2. Returns & sales
    DELETE FROM public.supplier_return_items WHERE id IS NOT NULL;
    DELETE FROM public.supplier_returns WHERE id IS NOT NULL;
    DELETE FROM public.sales_return_items WHERE id IS NOT NULL;
    DELETE FROM public.sales_returns WHERE id IS NOT NULL;
    DELETE FROM public.sale_line_snapshots WHERE line_id IS NOT NULL;
    DELETE FROM public.sales_items WHERE id IS NOT NULL;
    DELETE FROM public.sales_invoices WHERE id IS NOT NULL;

    -- 3. Cash, vouchers, expenses & accounting journal postings
    DELETE FROM public.cash_transactions WHERE id IS NOT NULL;
    DELETE FROM public.cash_shifts WHERE id IS NOT NULL;
    DELETE FROM public.daily_cash_closings WHERE business_date IS NOT NULL;
    DELETE FROM public.vouchers WHERE id IS NOT NULL;
    DELETE FROM public.general_expenses WHERE id IS NOT NULL;
    DELETE FROM public.general_ledger WHERE id IS NOT NULL;
    UPDATE public.fiscal_years SET closing_entry_id = NULL WHERE closing_entry_id IS NOT NULL;
    UPDATE public.journal_entries
    SET reversal_of_id = NULL, reversed_by_id = NULL
    WHERE reversal_of_id IS NOT NULL OR reversed_by_id IS NOT NULL;
    DELETE FROM public.journal_lines WHERE id IS NOT NULL;
    DELETE FROM public.journal_entries WHERE id IS NOT NULL;

    -- 4. Customers, purchase orders, inventory & products
    DELETE FROM public.customer_legacy_entries WHERE id IS NOT NULL;
    DELETE FROM public.customers WHERE id IS NOT NULL;
    DELETE FROM public.purchase_order_items WHERE id IS NOT NULL;
    DELETE FROM public.purchase_orders WHERE id IS NOT NULL;
    DELETE FROM public.product_suppliers WHERE product_id IS NOT NULL;
    DELETE FROM public.product_free_prices WHERE product_id IS NOT NULL;
    DELETE FROM public.product_units WHERE product_id IS NOT NULL;
    DELETE FROM public.shelf_stock WHERE product_id IS NOT NULL;
    DELETE FROM public.stock_minimums WHERE product_id IS NOT NULL;
    DELETE FROM public.reorder_requests WHERE id IS NOT NULL;
    DELETE FROM public.stock_movements WHERE id IS NOT NULL;
    DELETE FROM public.purchase_items WHERE id IS NOT NULL;
    DELETE FROM public.purchase_invoices WHERE id IS NOT NULL;
    DELETE FROM public.stock WHERE product_id IS NOT NULL;
    DELETE FROM public.products WHERE id IS NOT NULL;

    -- 5. Backups & catalog base definitions
    DELETE FROM public.backups WHERE id IS NOT NULL;
    DELETE FROM public.custom_fields WHERE id IS NOT NULL;
    DELETE FROM public.units WHERE id IS NOT NULL;
    DELETE FROM public.categories WHERE id IS NOT NULL;
    DELETE FROM public.suppliers WHERE id IS NOT NULL;
    DELETE FROM public.warehouses WHERE id IS NOT NULL;

  ELSE
    RAISE EXCEPTION 'نوع حذف غير معروف';
  END IF;
END
$function$;

REVOKE ALL ON FUNCTION public.admin_purge(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_purge(text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

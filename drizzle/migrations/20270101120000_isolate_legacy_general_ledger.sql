-- Isolate legacy create_accounting_entry -> general_ledger triggers
-- Preserves all existing journal_entries / journal_lines rows untouched.
-- Preserves public.general_ledger table for archival history and service_order compatibility.
--
-- Documented legacy trigger definitions BEFORE removal:
-- 1) public.stock_movements.trg_stock_adjustment:
--    CREATE TRIGGER trg_stock_adjustment AFTER INSERT ON public.stock_movements
--    FOR EACH ROW EXECUTE FUNCTION on_stock_adjustment()
--    (Previously wrote NEW.quantity as a monetary debit/credit into general_ledger via
--     create_accounting_entry('inventory_adjustment', 'stock_movements', ...).)
-- 2) public.sales_invoices.trg_sale_posted:
--    CREATE TRIGGER trg_sale_posted AFTER INSERT ON public.sales_invoices
--    FOR EACH ROW EXECUTE FUNCTION on_sale_posted()
--    (Fired on draft INSERT with no status guard; official entries are created on post_sale
--     via fn_generate_sales_journal -> journal_entries.)
-- 3) public.vouchers.trg_payment_posted:
--    CREATE TRIGGER trg_payment_posted AFTER INSERT ON public.vouchers
--    FOR EACH ROW EXECUTE FUNCTION on_payment_posted()
--    (Fired on draft INSERT with no status guard and checked ILIKE '%cash%' ignoring Arabic;
--     official entries are created by trg_voucher_journal -> fn_generate_voucher_journal.)
-- 4) public.purchase_invoices.trg_purchase_posted:
--    CREATE TRIGGER trg_purchase_posted AFTER INSERT ON public.purchase_invoices
--    FOR EACH ROW EXECUTE FUNCTION on_purchase_posted()
--    (Fired on draft INSERT with no status guard; official entries are created on post_purchase
--     via fn_generate_purchase_journal -> journal_entries.)
--
-- Previously removed on sales_returns (migration 20270101110000):
-- - trg_return_posted (AFTER INSERT -> on_return_posted())
-- - trg_on_return_posted (AFTER UPDATE -> on_return_posted())
-- Active official trigger retained:
-- - sales_returns.trg_sales_return_journal -> trg_sales_return_journal() -> fn_generate_return_journal()
-- - vouchers.trg_voucher_journal -> trg_voucher_posted() -> fn_generate_voucher_journal()
-- - general_expenses.trg_expense_journal -> trg_expense_posted() -> fn_generate_expense_journal()
-- - supplier_returns.trg_supplier_return_journal -> trg_supplier_return_journal() -> fn_generate_supplier_return_journal()
--
-- Note: auto_journal() and service_write_journal() are intentionally preserved intact because
-- service_write_journal verifies general_ledger sums for source_table = 'service_order'.
-- All accounting UI screens (including /accounting/general-ledger) now read from
-- journal_entries + journal_lines as the single source of truth.

DROP TRIGGER IF EXISTS trg_stock_adjustment ON public.stock_movements;
DROP TRIGGER IF EXISTS trg_sale_posted ON public.sales_invoices;
DROP TRIGGER IF EXISTS trg_payment_posted ON public.vouchers;
DROP TRIGGER IF EXISTS trg_purchase_posted ON public.purchase_invoices;

COMMENT ON TABLE public.general_ledger IS
  'Archived legacy ledger table kept for history and service_order verification only. Primary accounting source of truth is journal_entries + journal_lines.';

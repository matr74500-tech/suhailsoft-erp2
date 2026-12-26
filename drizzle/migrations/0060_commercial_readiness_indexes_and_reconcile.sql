-- 0060_commercial_readiness_indexes_and_reconcile.sql
-- Safe commercial readiness hardening (non-destructive, idempotent):
-- 1. Fixes public.reconcile_customer_balances() to include posted customer
--    payment vouchers (`kind = 'payment'`), which increase the customer balance
--    and were previously omitted (causing false discrepancies for customers
--    with payment vouchers).
-- 2. Adds missing B-tree indexes for all 33 single-column foreign keys in
--    schema `public` to eliminate sequential scans on joins/cascades as data grows.

BEGIN;

CREATE OR REPLACE FUNCTION public.reconcile_customer_balances()
RETURNS TABLE(
  customer_id uuid,
  customer_name text,
  stored_balance numeric,
  computed_balance numeric,
  discrepancy numeric
)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  WITH stored AS (
    SELECT c.id, c.name, c.balance_yer AS stored_b
    FROM public.customers c
  ),
  computed AS (
    SELECT c.id,
      -- Posted sales invoices minus paid_amount
      COALESCE((
        SELECT SUM(GREATEST(0,
          si.total_yer
          - COALESCE(si.paid_amount, 0) * COALESCE(si.exchange_rate_to_yer, 1)
        ))
        FROM public.sales_invoices si
        WHERE si.customer_id = c.id AND si.status = 'posted'
      ), 0)
      -- Payment vouchers (kind='payment') increase what customer owes
      + COALESCE((
        SELECT SUM(v.amount * COALESCE(v.exchange_rate_to_yer, 1))
        FROM public.vouchers v
        WHERE v.customer_id = c.id AND v.kind = 'payment' AND v.status = 'posted'
      ), 0)
      -- Receipt vouchers (kind='receipt') decrease what customer owes
      - COALESCE((
        SELECT SUM(v.amount * COALESCE(v.exchange_rate_to_yer, 1))
        FROM public.vouchers v
        WHERE v.customer_id = c.id AND v.kind = 'receipt' AND v.status = 'posted'
      ), 0)
      -- Credit sales returns reduce customer balance
      - COALESCE((
        SELECT SUM(sr.total_yer)
        FROM public.sales_returns sr
        WHERE sr.customer_id = c.id
          AND sr.status = 'posted'
          AND sr.refund_kind = 'credit'
      ), 0)
      -- Imported legacy ledger entries (debit increases balance)
      + COALESCE((
        SELECT SUM(cle.debit_yer - cle.credit_yer)
        FROM public.customer_legacy_entries cle
        WHERE cle.customer_id = c.id
      ), 0)
      AS computed_b
    FROM public.customers c
  )
  SELECT st.id, st.name, st.stored_b, cp.computed_b,
         st.stored_b - cp.computed_b
  FROM stored st
  JOIN computed cp ON st.id = cp.id
  WHERE ABS(st.stored_b - cp.computed_b) > 0.01;
END
$function$;

CREATE INDEX IF NOT EXISTS idx_account_balances_fiscal_period_id ON public.account_balances (fiscal_period_id);
CREATE INDEX IF NOT EXISTS idx_account_mappings_account_id ON public.account_mappings (account_id);
CREATE INDEX IF NOT EXISTS idx_account_mappings_last_used_by ON public.account_mappings (last_used_by);
CREATE INDEX IF NOT EXISTS idx_accounts_parent_id ON public.accounts (parent_id);
CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_account_id ON public.bank_reconciliations (account_id);
CREATE INDEX IF NOT EXISTS idx_budgets_account_id ON public.budgets (account_id);
CREATE INDEX IF NOT EXISTS idx_delivery_note_items_delivery_id ON public.delivery_note_items (delivery_id);
CREATE INDEX IF NOT EXISTS idx_delivery_note_items_product_id ON public.delivery_note_items (product_id);
CREATE INDEX IF NOT EXISTS idx_delivery_notes_customer_id ON public.delivery_notes (customer_id);
CREATE INDEX IF NOT EXISTS idx_delivery_notes_sales_rep_id ON public.delivery_notes (sales_rep_id);
CREATE INDEX IF NOT EXISTS idx_delivery_notes_source_invoice_id ON public.delivery_notes (source_invoice_id);
CREATE INDEX IF NOT EXISTS idx_delivery_notes_warehouse_id ON public.delivery_notes (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_fiscal_period_id ON public.journal_entries (fiscal_period_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_draft_rewards_reward_id ON public.loyalty_draft_rewards (reward_id);
CREATE INDEX IF NOT EXISTS idx_payment_allocations_wallet_id ON public.payment_allocations (wallet_id);
CREATE INDEX IF NOT EXISTS idx_quotation_items_product_id ON public.quotation_items (product_id);
CREATE INDEX IF NOT EXISTS idx_quotation_items_quotation_id ON public.quotation_items (quotation_id);
CREATE INDEX IF NOT EXISTS idx_quotations_converted_invoice_id ON public.quotations (converted_invoice_id);
CREATE INDEX IF NOT EXISTS idx_quotations_customer_id ON public.quotations (customer_id);
CREATE INDEX IF NOT EXISTS idx_quotations_sales_rep_id ON public.quotations (sales_rep_id);
CREATE INDEX IF NOT EXISTS idx_quotations_warehouse_id ON public.quotations (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_sales_order_items_order_id ON public.sales_order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_sales_order_items_product_id ON public.sales_order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_converted_invoice_id ON public.sales_orders (converted_invoice_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_customer_id ON public.sales_orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_sales_rep_id ON public.sales_orders (sales_rep_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_warehouse_id ON public.sales_orders (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_sales_return_items_original_line_id ON public.sales_return_items (original_line_id);
CREATE INDEX IF NOT EXISTS idx_service_order_materials_warehouse_id ON public.service_order_materials (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_service_order_operations_order_id ON public.service_order_operations (order_id);
CREATE INDEX IF NOT EXISTS idx_service_orders_currency_code ON public.service_orders (currency_code);
CREATE INDEX IF NOT EXISTS idx_service_orders_wallet_id ON public.service_orders (wallet_id);
CREATE INDEX IF NOT EXISTS idx_wallets__account_id ON public.wallets_ (account_id);

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Minimal local fixture for the payment allocation columns required by 0055.
CREATE TABLE public.payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id uuid REFERENCES public.vouchers(id),
  invoice_id uuid NOT NULL REFERENCES public.sales_invoices(id),
  amount numeric NOT NULL,
  payment_method text,
  wallet_id uuid REFERENCES public.wallets_(id),
  allocation_type text NOT NULL DEFAULT 'invoice_allocation'
);
ALTER TABLE public.cash_transactions DROP CONSTRAINT IF EXISTS cash_transactions_source_type_source_id_key;
ALTER TABLE public.cash_transactions ADD UNIQUE(source_type,source_id,payment_method);

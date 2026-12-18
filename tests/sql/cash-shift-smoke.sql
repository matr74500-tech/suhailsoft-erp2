BEGIN;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (auth.uid(), 'shift-smoke@example.invalid', '{}');
INSERT INTO public.warehouses (id, name)
VALUES ('10000000-0000-4000-8000-000000000002', 'Shift smoke warehouse');
INSERT INTO public.products (id, name, code, unit, price, cost)
VALUES ('10000000-0000-4000-8000-000000000003', 'Shift smoke product', 'SHIFT-SMOKE', 'each', 100, 40);
INSERT INTO public.stock (product_id, warehouse_id, quantity)
VALUES ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 10);

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  warehouse constant uuid := '10000000-0000-4000-8000-000000000002';
  product constant uuid := '10000000-0000-4000-8000-000000000003';
  sale_op constant uuid := '10000000-0000-4000-8000-000000000004';
  return_op constant uuid := '10000000-0000-4000-8000-000000000005';
  shift_id uuid;
  sale_id uuid;
  return_id uuid;
  quantity_found numeric;
  matching_entries integer;
  left_total numeric;
  right_total numeric;
BEGIN
  shift_id := public.open_cash_shift('{"YER":50}');
  sale_id := public.save_sale_draft(
    NULL, NULL, 'Walk-in', warehouse, 'YER', 1, 'نقدي', true, 220, 0, 0, 'Shift smoke',
    jsonb_build_array(jsonb_build_object(
      'product_id', product, 'quantity', 2, 'unit_price_yer', 100,
      'price_tier', 'price', 'warehouse_id', warehouse, 'unit_name', 'each'
    )),
    NULL, false, NULL, NULL
  );

  PERFORM public.post_sale_offline(sale_id, sale_op);
  PERFORM public.post_sale_offline(sale_id, sale_op);
  SELECT quantity INTO quantity_found FROM public.stock
    WHERE product_id = product AND warehouse_id = warehouse;
  IF quantity_found IS DISTINCT FROM 8 THEN
    RAISE EXCEPTION 'Expected stock 8 after posting the sale twice; got %', quantity_found;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sales_invoices WHERE id = sale_id AND status = 'posted' AND total_yer = 200
  ) THEN
    RAISE EXCEPTION 'Expected one posted sale for 200 YER';
  END IF;

  return_id := public.post_return(
    return_op, sale_id, NULL, 'Walk-in', warehouse, 'YER', 1, 'cash', 'نقدي', 'Shift smoke',
    jsonb_build_array(jsonb_build_object(
      'product_id', product, 'quantity', 1, 'unit_price_yer', 100,
      'condition', 'intact', 'disposition', 'restock'
    ))
  );
  SELECT quantity INTO quantity_found FROM public.stock
    WHERE product_id = product AND warehouse_id = warehouse;
  IF quantity_found IS DISTINCT FROM 9 THEN
    RAISE EXCEPTION 'Expected stock 9 after a one-unit return; got %', quantity_found;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sales_returns WHERE id = return_id AND status = 'posted' AND total_yer = 100
  ) THEN
    RAISE EXCEPTION 'Expected one posted return for 100 YER';
  END IF;
  IF (SELECT count(*) FROM public.cash_transactions
      WHERE (source_id = sale_id AND source_type = 'sale' AND amount = 220)
         OR (source_id = return_id AND source_type = 'return' AND amount = -100)) <> 2 THEN
    RAISE EXCEPTION 'Expected one cash receipt and one refund';
  END IF;

  PERFORM public.close_cash_shift(shift_id, '{"YER":170}', 'Shift smoke');
  IF NOT EXISTS (
    SELECT 1 FROM public.cash_shifts WHERE id = shift_id AND status = 'closed'
      AND (expected->>'YER')::numeric = 170 AND (difference->>'YER')::numeric = 0
  ) THEN
    RAISE EXCEPTION 'Expected a closed shift with 170 YER and no difference; found %',
      (SELECT to_jsonb(s) FROM public.cash_shifts s WHERE id = shift_id);
  END IF;

  -- Amounts include inventory cost: 220 + (2 x 40), and 100 + (1 x 40).
  SELECT count(*), sum(total_debit_base), sum(total_credit_base)
    INTO matching_entries, left_total, right_total
    FROM public.journal_entries
    WHERE status = 'posted' AND source_type = 'sales_invoice' AND source_id = sale_id;
  IF matching_entries <> 1 OR left_total IS DISTINCT FROM 300 OR right_total IS DISTINCT FROM 300 THEN
    RAISE EXCEPTION 'Expected one balanced sale journal for 300 YER; got % entry(s), debit %, credit %', matching_entries, left_total, right_total;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.general_ledger
    WHERE source_key = sale_id AND account_code = '4100' AND credit = 20
  ) THEN
    RAISE EXCEPTION 'Expected 20 YER of other income';
  END IF;
  SELECT count(*), sum(total_debit_base), sum(total_credit_base)
    INTO matching_entries, left_total, right_total
    FROM public.journal_entries
    WHERE status = 'posted' AND source_type = 'sales_return' AND source_id = return_id;
  IF matching_entries <> 1 OR left_total IS DISTINCT FROM 140 OR right_total IS DISTINCT FROM 140 THEN
    RAISE EXCEPTION 'Expected one balanced return journal for 140 YER; got % entry(s), debit %, credit %', matching_entries, left_total, right_total;
  END IF;
END
$$;
ROLLBACK;

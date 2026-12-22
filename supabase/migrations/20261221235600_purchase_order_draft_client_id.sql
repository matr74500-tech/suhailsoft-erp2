-- Local and online creation must use the same UUID so a retry cannot duplicate an order.
CREATE OR REPLACE FUNCTION public.save_purchase_order_draft_offline(
  _id uuid, _supplier_id uuid, _warehouse uuid, _notes text, _items jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.employee_can(auth.uid(),'pages','purchase_orders')
    OR NOT public.employee_can(auth.uid(),'actions','purchase_orders.manage') THEN
    RAISE EXCEPTION 'غير مصرح بإدارة أوامر الشراء' USING ERRCODE='42501';
  END IF;
  IF _id IS NULL THEN RAISE EXCEPTION 'معرّف أمر الشراء مطلوب'; END IF;
  INSERT INTO public.purchase_orders(id,supplier_id,warehouse_id,notes,created_by)
    VALUES (_id,_supplier_id,_warehouse,_notes,auth.uid()) ON CONFLICT (id) DO NOTHING;
  -- The underlying save checks owner, draft status, supplier, warehouse and
  -- item validity, and rolls back the new header if any validation fails.
  RETURN public.save_purchase_order_draft(_id,_supplier_id,_warehouse,_notes,_items);
END;
$$;
REVOKE ALL ON FUNCTION public.save_purchase_order_draft_offline(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_purchase_order_draft_offline(uuid,uuid,uuid,text,jsonb) TO authenticated;

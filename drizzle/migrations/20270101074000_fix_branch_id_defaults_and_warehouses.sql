-- Ensure all branch-scoped records (including newly created warehouses) always receive a valid branch_id
-- instead of NULL, and backfill any existing NULL branch_id rows to the default main branch.

INSERT INTO public.branches (id, name, code, address, phone, is_active)
VALUES (
  '00000000-0000-0000-0000-000000000001'::uuid,
  'الفرع الرئيسي',
  'MAIN',
  'العنوان الرئيسي',
  '',
  true
)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.resolve_default_branch_id(_preferred_warehouse_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  IF _preferred_warehouse_id IS NOT NULL THEN
    SELECT w.branch_id INTO v_branch_id
    FROM public.warehouses w
    WHERE w.id = _preferred_warehouse_id;
    IF v_branch_id IS NOT NULL THEN
      RETURN v_branch_id;
    END IF;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    SELECT p.branch_id INTO v_branch_id
    FROM public.profiles p
    WHERE p.id = auth.uid();
    IF v_branch_id IS NOT NULL THEN
      RETURN v_branch_id;
    END IF;
  END IF;

  SELECT b.id INTO v_branch_id
  FROM public.branches b
  WHERE b.id = '00000000-0000-0000-0000-000000000001'::uuid;
  IF v_branch_id IS NOT NULL THEN
    RETURN v_branch_id;
  END IF;

  SELECT b.id INTO v_branch_id
  FROM public.branches b
  WHERE b.is_active
  ORDER BY b.created_at
  LIMIT 1;

  RETURN v_branch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_default_branch_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_warehouse_id uuid;
BEGIN
  IF NEW.branch_id IS NULL THEN
    IF TG_TABLE_NAME IN ('stock', 'reorder_requests', 'stock_movements') THEN
      v_warehouse_id := NEW.warehouse_id;
    END IF;
    NEW.branch_id := public.resolve_default_branch_id(v_warehouse_id);
  END IF;
  RETURN NEW;
END;
$$;

-- Backfill any existing NULL branch_id rows across all branch-scoped tables
UPDATE public.warehouses
SET branch_id = public.resolve_default_branch_id(NULL)
WHERE branch_id IS NULL;

UPDATE public.profiles
SET branch_id = public.resolve_default_branch_id(NULL)
WHERE branch_id IS NULL;

UPDATE public.products
SET branch_id = public.resolve_default_branch_id(warehouse_id)
WHERE branch_id IS NULL;

UPDATE public.stock
SET branch_id = public.resolve_default_branch_id(warehouse_id)
WHERE branch_id IS NULL;

UPDATE public.customers
SET branch_id = public.resolve_default_branch_id(NULL)
WHERE branch_id IS NULL;

UPDATE public.sales_invoices
SET branch_id = public.resolve_default_branch_id(NULL)
WHERE branch_id IS NULL;

UPDATE public.reorder_requests
SET branch_id = public.resolve_default_branch_id(warehouse_id)
WHERE branch_id IS NULL;

UPDATE public.stock_movements
SET branch_id = public.resolve_default_branch_id(warehouse_id)
WHERE branch_id IS NULL;

-- Attach BEFORE INSERT triggers so future inserts without explicit branch_id never default to NULL
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'warehouses',
    'profiles',
    'products',
    'stock',
    'customers',
    'sales_invoices',
    'reorder_requests',
    'stock_movements'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_assign_default_branch_id ON public.%I;', tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_assign_default_branch_id BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.assign_default_branch_id();',
      tbl
    );
  END LOOP;
END $$;

-- Update save_catalog_setting_offline (single canonical uuid signature) so warehouse upserts preserve or assign branch_id
DROP FUNCTION IF EXISTS public.save_catalog_setting_offline(text, text, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.save_catalog_setting_offline(
  _operation_id uuid,
  _table text,
  _id uuid,
  _record jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r jsonb := coalesce(_record, '{}'::jsonb);
  v_branch_id uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.offline_operation_receipts WHERE operation_id = _operation_id) THEN
    RETURN _id;
  END IF;

  IF NOT public.employee_can(auth.uid(), 'pages', 'settings')
     OR NOT public.employee_can(auth.uid(), 'actions', 'settings.manage') THEN
    RAISE EXCEPTION 'غير مصرح بإدارة الإعدادات';
  END IF;

  IF _table = 'categories' THEN
    IF EXISTS (SELECT 1 FROM public.categories WHERE id = _id) THEN
      UPDATE public.categories
      SET name = coalesce(r->>'name', name),
          prefix = coalesce(r->>'prefix', prefix)
      WHERE id = _id;
    ELSE
      INSERT INTO public.categories (id, name, prefix)
      VALUES (_id, r->>'name', coalesce(r->>'prefix', 'ITM'));
    END IF;
  ELSIF _table = 'warehouses' THEN
    v_branch_id := coalesce(
      nullif(btrim(coalesce(r->>'branch_id', '')), '')::uuid,
      public.resolve_default_branch_id(NULL)
    );
    IF EXISTS (SELECT 1 FROM public.warehouses WHERE id = _id) THEN
      UPDATE public.warehouses
      SET name = coalesce(r->>'name', name),
          branch_id = coalesce(nullif(btrim(coalesce(r->>'branch_id', '')), '')::uuid, branch_id, v_branch_id)
      WHERE id = _id;
    ELSE
      INSERT INTO public.warehouses (id, name, branch_id)
      VALUES (_id, r->>'name', v_branch_id);
    END IF;
  ELSIF _table = 'units' THEN
    IF EXISTS (SELECT 1 FROM public.units WHERE id = _id) THEN
      UPDATE public.units
      SET name = coalesce(r->>'name', name),
          factor = coalesce((r->>'factor')::numeric, factor)
      WHERE id = _id;
    ELSE
      INSERT INTO public.units (id, name, factor)
      VALUES (_id, r->>'name', coalesce((r->>'factor')::numeric, 1));
    END IF;
  ELSIF _table = 'custom_fields' THEN
    IF EXISTS (SELECT 1 FROM public.custom_fields WHERE id = _id) THEN
      UPDATE public.custom_fields
      SET name = coalesce(r->>'name', name),
          kind = coalesce(r->>'kind', kind),
          options = CASE
            WHEN r ? 'options' THEN ARRAY(SELECT jsonb_array_elements_text(r->'options'))
            ELSE options
          END
      WHERE id = _id;
    ELSE
      INSERT INTO public.custom_fields (id, name, kind, options)
      VALUES (
        _id,
        r->>'name',
        coalesce(r->>'kind', 'text'),
        coalesce(ARRAY(SELECT jsonb_array_elements_text(r->'options')), ARRAY[]::text[])
      );
    END IF;
  ELSE
    RAISE EXCEPTION 'نوع إعداد غير مدعوم';
  END IF;

  INSERT INTO public.offline_operation_receipts (operation_id, operation_kind, user_id)
  VALUES (_operation_id, 'save_catalog_setting', auth.uid());

  RETURN _id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_catalog_setting_offline(uuid, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_catalog_setting_offline(uuid, text, uuid, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

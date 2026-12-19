BEGIN;

DO $preflight$
BEGIN
  IF to_regprocedure('public.auto_journal(text,text,uuid,text,date,text,jsonb)') IS NULL
     OR to_regprocedure('public.ensure_fiscal_period(date)') IS NULL THEN
    RAISE EXCEPTION 'ترحيل الخدمات يتطلب مولد القيود والفترات المحاسبية للمشروع';
  END IF;
END $preflight$;

CREATE TABLE public.service_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  category text,
  default_price numeric(18,4) NOT NULL DEFAULT 0 CHECK (default_price >= 0 AND default_price <> 'NaN'),
  material_policy text NOT NULL DEFAULT 'optional' CHECK (material_policy IN ('required','optional','none')),
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX service_types_name_idx ON public.service_types (lower(btrim(name)));

CREATE TABLE public.service_orders (
  id uuid PRIMARY KEY,
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  service_type_id uuid REFERENCES public.service_types(id) ON DELETE RESTRICT,
  service_name text NOT NULL CHECK (btrim(service_name) <> ''),
  customer_id uuid REFERENCES public.customers(id) ON DELETE RESTRICT,
  received_by text NOT NULL,
  performers text[] NOT NULL DEFAULT '{}',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0 AND quantity <> 'NaN'),
  revenue numeric(18,4) NOT NULL CHECK (revenue >= 0 AND revenue <> 'NaN'),
  material_cost numeric(18,4) NOT NULL DEFAULT 0,
  has_inventory boolean NOT NULL DEFAULT false,
  labor_cost numeric(18,4) NOT NULL CHECK (labor_cost >= 0 AND labor_cost <> 'NaN'),
  other_cost numeric(18,4) NOT NULL CHECK (other_cost >= 0 AND other_cost <> 'NaN'),
  net_profit numeric(18,4) GENERATED ALWAYS AS (revenue - material_cost - labor_cost - other_cost) STORED,
  currency_code text NOT NULL REFERENCES public.currencies(code),
  rate_to_yer numeric NOT NULL CHECK (rate_to_yer > 0 AND rate_to_yer < 'Infinity'),
  payment_method text NOT NULL CHECK (payment_method IN ('cash','bank','wallet')),
  wallet_id uuid,
  status text NOT NULL CHECK (status IN ('pending','completed','cancelled')),
  service_date date NOT NULL,
  notes text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1,
  posting_id uuid,
  created_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((payment_method = 'wallet') = (wallet_id IS NOT NULL))
);
CREATE INDEX service_orders_date_idx ON public.service_orders(service_date DESC, number DESC);
CREATE INDEX service_orders_type_idx ON public.service_orders(service_type_id, service_date DESC);
CREATE INDEX service_orders_status_idx ON public.service_orders(status, service_date DESC);
CREATE INDEX service_orders_payment_idx ON public.service_orders(payment_method, service_date DESC);
CREATE INDEX service_orders_customer_idx ON public.service_orders(customer_id) WHERE customer_id IS NOT NULL;

CREATE TABLE public.service_order_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (btrim(description) <> ''),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0 AND quantity <> 'NaN'),
  unit_cost numeric(24,10) NOT NULL CHECK (unit_cost >= 0 AND unit_cost <> 'NaN'),
  total_cost numeric(18,4) GENERATED ALWAYS AS (round(quantity * unit_cost,4)) STORED,
  CHECK ((product_id IS NULL) = (warehouse_id IS NULL))
);
CREATE INDEX service_order_materials_order_idx ON public.service_order_materials(order_id);
CREATE INDEX service_order_materials_stock_idx ON public.service_order_materials(product_id, warehouse_id) WHERE product_id IS NOT NULL;

CREATE TABLE public.service_order_operations (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  request jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_types,public.service_orders,public.service_order_materials,public.service_order_operations FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.service_types,public.service_orders,public.service_order_materials TO authenticated;
CREATE POLICY service_types_read ON public.service_types FOR SELECT TO authenticated USING ((SELECT public.employee_can(auth.uid(),'pages','sales')));
CREATE POLICY service_orders_read ON public.service_orders FOR SELECT TO authenticated USING (
  (SELECT public.employee_can(auth.uid(),'pages','sales')) AND
  (NOT has_inventory OR (SELECT public.employee_can(auth.uid(),'fields','cost'))));
CREATE POLICY service_materials_read ON public.service_order_materials FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id=order_id));

-- Extend the existing checks without removing installation-specific values.
DO $constraints$
DECLARE c record; prior text;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('public.cash_transactions','cash_transactions_source_type_check','source_type = ''service_order'''),
    ('public.stock_movements','stock_movements_kind_check','kind IN (''service_use'',''service_restore'')')
  ) v(rel, name, extra)
  LOOP
    SELECT pg_get_expr(conbin,conrelid) INTO prior FROM pg_constraint
    WHERE conrelid=c.rel::regclass AND conname=c.name AND contype='c';
    IF prior IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I, ADD CONSTRAINT %I CHECK ((%s) OR (%s))',
        c.rel::regclass,c.name,c.name,prior,c.extra);
    END IF;
  END LOOP;
  IF to_regclass('public.wallets_') IS NOT NULL THEN
    ALTER TABLE public.service_orders ADD CONSTRAINT service_orders_wallet_fk
      FOREIGN KEY (wallet_id) REFERENCES public.wallets_(id) ON DELETE RESTRICT;
  END IF;
END
$constraints$;

INSERT INTO public.accounts(code,name_ar,name_en,account_type,normal_balance)
VALUES ('4195','إيراد الأعمال والخدمات','Service operating income','revenue','credit'),
       ('5195','التكاليف المباشرة للأعمال والخدمات','Service direct costs','expense','debit'),
       ('2195','تكاليف أعمال وخدمات مستحقة','Accrued service costs','liability','credit')
ON CONFLICT (code) DO NOTHING;
DO $accounts$
BEGIN
  IF (SELECT count(*) FROM public.accounts WHERE (code,account_type) IN
        (('4195','revenue'),('5195','expense'),('2195','liability')) AND is_active AND NOT is_group) <> 3 THEN
    RAISE EXCEPTION 'راجع توافق حسابات الخدمات 4195 و5195 و2195';
  END IF;
END $accounts$;

CREATE FUNCTION public.save_service_type(_id uuid, _name text, _category text, _default_price numeric, _material_policy text, _active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
  IF (public.employee_can(auth.uid(),'pages','sales') IS NOT TRUE) OR (public.employee_can(auth.uid(),'actions','sales.draft') IS NOT TRUE)
     OR ((_id IS NOT NULL OR NOT _active) AND (public.employee_can(auth.uid(),'actions','settings.manage') IS NOT TRUE)) THEN
    RAISE EXCEPTION 'غير مصرح بإدارة أنواع الأعمال';
  END IF;
  IF _id IS NULL THEN
    INSERT INTO public.service_types(name,category,default_price,material_policy,active)
    VALUES(btrim(_name),nullif(btrim(_category),''),_default_price,_material_policy,_active)
    RETURNING id INTO result;
  ELSE
    UPDATE public.service_types SET name=btrim(_name),category=nullif(btrim(_category),''),
      default_price=_default_price,material_policy=_material_policy,active=_active,updated_at=now()
    WHERE id=_id RETURNING id INTO result;
    IF result IS NULL THEN RAISE EXCEPTION 'نوع العمل غير موجود'; END IF;
  END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.service_wallet_options()
RETURNS TABLE(id uuid, name text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF (public.employee_can(auth.uid(),'pages','sales') IS NOT TRUE) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF to_regclass('public.wallets_') IS NOT NULL THEN
    RETURN QUERY EXECUTE 'SELECT w.id,w.name FROM public.wallets_ w JOIN public.accounts a ON a.id=w.account_id
      WHERE w.is_active AND a.is_active AND NOT a.is_group AND a.account_type=''asset'' ORDER BY w.name';
  END IF;
END $$;

CREATE FUNCTION public.service_write_journal(_event uuid,_order_number bigint,_day date,_reversal boolean,_lines jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE expected numeric; credited numeric; entry public.journal_entries;
BEGIN
  SELECT sum(coalesce((value->>'dr')::numeric,0)),sum(coalesce((value->>'cr')::numeric,0))
    INTO expected,credited FROM jsonb_array_elements(_lines);
  IF coalesce(expected,0)=0 AND coalesce(credited,0)=0 THEN RETURN; END IF;
  IF expected IS DISTINCT FROM credited THEN RAISE EXCEPTION 'قيد العمل غير متوازن'; END IF;
  PERFORM public.ensure_fiscal_period(_day);
  PERFORM 1 FROM public.fiscal_periods p JOIN public.fiscal_years y ON y.id=p.fiscal_year_id
    WHERE _day BETWEEN p.start_date AND p.end_date AND p.status='open' AND y.status='open'
    FOR SHARE OF p,y;
  IF NOT FOUND THEN RAISE EXCEPTION 'الفترة المحاسبية مغلقة'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_lines) l
    WHERE coalesce((l->>'dr')::numeric,(l->>'cr')::numeric,0)>0
      AND NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.code=l->>'code' AND a.is_active AND NOT a.is_group)) THEN
    RAISE EXCEPTION 'أحد الحسابات المطلوبة للعمل غير متاح';
  END IF;
  PERFORM public.auto_journal(CASE WHEN _reversal THEN 'reversal' ELSE 'sales' END,'service_order',_event,
    'S'||_order_number||'-'||_event,_day,
    CASE WHEN _reversal THEN 'عكس عملية خدمة ' ELSE 'عملية عمل أو خدمة ' END||_order_number,_lines);
  SELECT * INTO entry FROM public.journal_entries WHERE idempotency_key='service_order:'||_event;
  IF entry.total_debit_base IS DISTINCT FROM expected OR entry.total_credit_base IS DISTINCT FROM expected
     OR (SELECT sum(debit) FROM public.general_ledger WHERE source_table='service_order' AND source_key=_event) IS DISTINCT FROM expected
     OR (SELECT sum(credit) FROM public.general_ledger WHERE source_table='service_order' AND source_key=_event) IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'تعذر إثبات القيد المتوازن في الأستاذ العام';
  END IF;
END $$;

CREATE FUNCTION public.service_write_cash(_order public.service_orders,_event uuid,_direction integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF _order.payment_method <> 'cash' OR _order.revenue = 0 THEN RETURN; END IF;
  -- Serialize with the existing shift close when a shift is open. A reversal is a new movement today.
  PERFORM 1 FROM public.cash_shifts WHERE status='open' FOR SHARE;
  IF EXISTS (SELECT 1 FROM public.daily_cash_closings WHERE business_date=current_date AND currency_code=_order.currency_code) THEN
    RAISE EXCEPTION 'تم إقفال صندوق هذه العملة اليوم';
  END IF;
  INSERT INTO public.cash_transactions(source_type,source_id,currency_code,amount,rate_to_yer,payment_method,affects_drawer,created_by,created_at)
  VALUES('service_order',_event,_order.currency_code,_direction*_order.revenue,_order.rate_to_yer,'cash',true,auth.uid(),now());
END $$;

CREATE FUNCTION public.service_move_stock(_order uuid,_event uuid,_direction integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE material record;
BEGIN
  FOR material IN SELECT product_id,warehouse_id,sum(quantity) qty FROM public.service_order_materials
    WHERE order_id=_order AND product_id IS NOT NULL AND quantity>0
    GROUP BY product_id,warehouse_id ORDER BY product_id,warehouse_id
  LOOP
    UPDATE public.stock SET quantity=quantity+(_direction*material.qty),updated_at=now()
      WHERE product_id=material.product_id AND warehouse_id=material.warehouse_id
        AND quantity+(_direction*material.qty)>=0;
    IF NOT FOUND THEN RAISE EXCEPTION 'الرصيد المخزني غير كافٍ أو غير موجود للمادة'; END IF;
    INSERT INTO public.stock_movements(product_id,warehouse_id,kind,quantity,user_id,note,operation_id)
    VALUES(material.product_id,material.warehouse_id,CASE WHEN _direction<0 THEN 'service_use' ELSE 'service_restore' END,
      _direction*material.qty,auth.uid(),'عمل/خدمة '||_order,_event);
  END LOOP;
END $$;

CREATE FUNCTION public.save_service_order(_id uuid,_operation_id uuid,_expected_revision integer,_order jsonb,_materials jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  actor uuid:=auth.uid(); previous public.service_orders; saved public.service_orders;
  receipt public.service_order_operations; service_type public.service_types;
  payload public.service_orders; material record; lines jsonb; request jsonb;
  incoming jsonb; amount_base numeric; stock_base numeric; materials_base numeric; direct_base numeric;
  cash_account text; unit_price numeric; new_posting uuid; original_journal uuid; reversal_event uuid; stock_needed boolean;
BEGIN
  IF (public.employee_can(actor,'pages','sales') IS NOT TRUE) OR (public.employee_can(actor,'actions','sales.draft') IS NOT TRUE) THEN
    RAISE EXCEPTION 'غير مصرح بتسجيل الأعمال والخدمات';
  END IF;
  IF _id IS NULL OR _operation_id IS NULL OR _expected_revision IS NULL OR _expected_revision < 0
     OR jsonb_typeof(_order) IS DISTINCT FROM 'object'
     OR jsonb_typeof(_materials) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'بيانات العملية غير صالحة';
  END IF;
  IF jsonb_array_length(_materials)>100 THEN RAISE EXCEPTION 'الحد الأقصى للمواد في العملية ١٠٠ بند'; END IF;
  request:=jsonb_build_array(_expected_revision,_order,_materials);
  PERFORM pg_advisory_xact_lock(hashtextextended('service-op:'||_operation_id,0));
  SELECT * INTO receipt FROM public.service_order_operations WHERE id=_operation_id;
  IF FOUND THEN
    IF receipt.actor_id=actor AND receipt.order_id=_id AND receipt.request=request THEN RETURN _id; END IF;
    RAISE EXCEPTION 'معرف العملية مستخدم سابقاً';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('service-order:'||_id,0));
  SELECT * INTO previous FROM public.service_orders WHERE id=_id FOR UPDATE;
  IF coalesce(previous.revision,0)<>_expected_revision THEN
    RAISE EXCEPTION 'تغيرت العملية منذ فتحها؛ حدّث السجل وأعد المحاولة';
  END IF;
  payload:=jsonb_populate_record(NULL::public.service_orders,_order);
  IF payload.status IS NULL OR payload.status NOT IN ('pending','completed','cancelled') OR previous.status='cancelled'
     OR (previous.id IS NULL AND payload.status='cancelled') THEN
    RAISE EXCEPTION 'انتقال حالة العمل غير صالح';
  END IF;
  IF (payload.status<>'pending' OR previous.status='completed') AND (public.employee_can(actor,'actions','sales.post') IS NOT TRUE) THEN
    RAISE EXCEPTION 'غير مصرح باعتماد أو إلغاء العمل';
  END IF;
  incoming:=CASE WHEN payload.status='cancelled' THEN '[]'::jsonb ELSE _materials END;
  IF payload.status<>'cancelled' THEN
    IF payload.service_type_id IS NOT NULL THEN
      SELECT * INTO service_type FROM public.service_types WHERE id=payload.service_type_id FOR SHARE;
      IF service_type.id IS NULL OR (NOT service_type.active AND payload.service_type_id IS DISTINCT FROM previous.service_type_id) THEN
        RAISE EXCEPTION 'نوع العمل غير متاح';
      END IF;
      IF service_type.material_policy='none' AND jsonb_array_length(incoming)>0 THEN RAISE EXCEPTION 'نوع العمل لا يستخدم مواد'; END IF;
      IF service_type.material_policy='required' AND payload.status='completed' AND jsonb_array_length(incoming)=0 THEN
        RAISE EXCEPTION 'أضف مادة واحدة على الأقل لهذا النوع';
      END IF;
      payload.service_name:=CASE WHEN payload.service_type_id=previous.service_type_id THEN previous.service_name ELSE service_type.name END;
    END IF;
    IF nullif(btrim(payload.service_name),'') IS NULL OR nullif(btrim(payload.received_by),'') IS NULL
      OR payload.service_date IS NULL OR payload.service_date>current_date
      OR payload.quantity IS NULL OR NOT (payload.quantity>0 AND payload.quantity<'Infinity')
      OR payload.revenue IS NULL OR NOT (payload.revenue>=0 AND payload.revenue<'Infinity')
      OR payload.labor_cost IS NULL OR NOT (payload.labor_cost>=0 AND payload.labor_cost<'Infinity')
      OR payload.other_cost IS NULL OR NOT (payload.other_cost>=0 AND payload.other_cost<'Infinity')
      OR payload.payment_method IS NULL OR payload.payment_method NOT IN ('cash','bank','wallet')
      OR NOT EXISTS (SELECT 1 FROM public.currencies WHERE code=payload.currency_code AND active)
    THEN RAISE EXCEPTION 'تحقق من بيانات العمل والمبالغ والعملة'; END IF;
    IF payload.customer_id IS DISTINCT FROM previous.customer_id AND payload.customer_id IS NOT NULL
       AND ((public.employee_can(actor,'pages','customers') IS NOT TRUE) OR NOT EXISTS (
          SELECT 1 FROM public.customers WHERE id=payload.customer_id AND active
       )) THEN RAISE EXCEPTION 'العميل غير متاح'; END IF;
    IF previous.currency_code=payload.currency_code THEN
      payload.rate_to_yer:=previous.rate_to_yer;
    ELSE
      SELECT rate_to_yer INTO payload.rate_to_yer FROM public.exchange_rates
        WHERE currency_code=payload.currency_code AND effective_at<=now()
        ORDER BY effective_at DESC,created_at DESC,id DESC LIMIT 1;
      IF payload.currency_code='YER' THEN payload.rate_to_yer:=1; END IF;
    END IF;
    IF payload.rate_to_yer IS NULL THEN RAISE EXCEPTION 'لا يوجد سعر صرف معتمد للعملة'; END IF;
    IF payload.payment_method='wallet' THEN
      IF payload.wallet_id IS NULL OR to_regclass('public.wallets_') IS NULL THEN RAISE EXCEPTION 'اختر محفظة متاحة'; END IF;
      EXECUTE 'SELECT a.code FROM public.wallets_ w JOIN public.accounts a ON a.id=w.account_id
        WHERE w.id=$1 AND w.is_active AND a.is_active AND NOT a.is_group AND a.account_type=''asset'' FOR SHARE OF w,a'
        INTO cash_account USING payload.wallet_id;
      IF cash_account IS NULL THEN RAISE EXCEPTION 'المحفظة غير نشطة أو حسابها غير متاح'; END IF;
    ELSE
      payload.wallet_id:=NULL;
      cash_account:=CASE WHEN payload.payment_method='cash' THEN '1000' ELSE '1100' END;
    END IF;
  END IF;

  SELECT EXISTS(SELECT 1 FROM jsonb_to_recordset(incoming) m(product_id uuid) WHERE m.product_id IS NOT NULL)
    OR (previous.status='completed' AND EXISTS(
      SELECT 1 FROM public.service_order_materials WHERE order_id=_id AND product_id IS NOT NULL
    )) INTO stock_needed;
  IF stock_needed IS TRUE OR previous.has_inventory THEN
    IF (public.employee_can(actor,'pages','inventory') IS NOT TRUE) OR (public.employee_can(actor,'fields','quantity') IS NOT TRUE)
       OR (public.employee_can(actor,'fields','cost') IS NOT TRUE) THEN RAISE EXCEPTION 'غير مصرح باستخدام المواد المخزنية'; END IF;
    -- Lock the union in a stable order before a completed edit restores and consumes stock.
    PERFORM 1 FROM public.stock s WHERE (s.product_id,s.warehouse_id) IN (
      SELECT m.product_id,m.warehouse_id FROM jsonb_to_recordset(incoming) m(product_id uuid,warehouse_id uuid)
      UNION SELECT product_id,warehouse_id FROM public.service_order_materials WHERE order_id=_id AND previous.status='completed'
    ) ORDER BY s.product_id,s.warehouse_id FOR UPDATE;
  END IF;

  IF previous.status='completed' THEN
    reversal_event:=gen_random_uuid();
    PERFORM public.service_move_stock(_id,reversal_event,1);
    SELECT id INTO original_journal FROM public.journal_entries WHERE idempotency_key='service_order:'||previous.posting_id;
    IF original_journal IS NULL AND round(previous.revenue*previous.rate_to_yer,4)
      +round(previous.material_cost*previous.rate_to_yer,4)+round((previous.labor_cost+previous.other_cost)*previous.rate_to_yer,4)>0 THEN
      RAISE EXCEPTION 'تعذر تحديد القيد الأصلي لعكس العملية';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('code',a.code,'dr',l.credit_base,'cr',l.debit_base) ORDER BY l.line_no),'[]')
    INTO lines FROM public.journal_lines l JOIN public.accounts a ON a.id=l.account_id
    WHERE l.journal_entry_id=original_journal;
    PERFORM public.service_write_journal(reversal_event,previous.number,current_date,true,lines);
    IF original_journal IS NOT NULL THEN
      UPDATE public.journal_entries SET reversal_of_id=original_journal WHERE idempotency_key='service_order:'||reversal_event;
    END IF;
    PERFORM public.service_write_cash(previous,reversal_event,-1);
  END IF;

  IF payload.status='cancelled' THEN
    UPDATE public.service_orders SET status='cancelled',revision=revision+1,updated_at=now() WHERE id=_id;
  ELSE
    INSERT INTO public.service_orders(id,service_type_id,service_name,customer_id,received_by,performers,quantity,
      revenue,labor_cost,other_cost,currency_code,rate_to_yer,payment_method,wallet_id,status,service_date,notes,created_by)
    VALUES(_id,payload.service_type_id,btrim(payload.service_name),payload.customer_id,btrim(payload.received_by),
      coalesce(payload.performers,'{}'),payload.quantity,payload.revenue,payload.labor_cost,payload.other_cost,payload.currency_code,
      payload.rate_to_yer,payload.payment_method,payload.wallet_id,payload.status,payload.service_date,coalesce(payload.notes,''),actor)
    ON CONFLICT (id) DO UPDATE SET service_type_id=excluded.service_type_id,service_name=excluded.service_name,
      customer_id=excluded.customer_id,received_by=excluded.received_by,performers=excluded.performers,quantity=excluded.quantity,
      revenue=excluded.revenue,labor_cost=excluded.labor_cost,other_cost=excluded.other_cost,
      currency_code=excluded.currency_code,rate_to_yer=excluded.rate_to_yer,payment_method=excluded.payment_method,wallet_id=excluded.wallet_id,
      status=excluded.status,service_date=excluded.service_date,notes=excluded.notes,
      revision=service_orders.revision+1,updated_at=now(),posting_id=NULL
    RETURNING * INTO saved;
    DELETE FROM public.service_order_materials WHERE order_id=_id;
    FOR material IN SELECT * FROM jsonb_to_recordset(incoming) m(product_id uuid,warehouse_id uuid,description text,quantity numeric,unit_cost numeric)
    LOOP
      IF material.quantity IS NULL OR NOT (material.quantity>0 AND material.quantity<'Infinity') THEN RAISE EXCEPTION 'كمية المادة غير صالحة'; END IF;
      IF material.product_id IS NOT NULL THEN
        IF material.warehouse_id IS NULL THEN RAISE EXCEPTION 'اختر مستودع المادة'; END IF;
        SELECT round(p.cost/payload.rate_to_yer,10),p.name INTO unit_price,material.description
          FROM public.products p WHERE p.id=material.product_id FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'الصنف المخزني غير موجود'; END IF;
      ELSE
        IF material.warehouse_id IS NOT NULL THEN RAISE EXCEPTION 'لا تربط المادة اليدوية بمستودع'; END IF;
        unit_price:=material.unit_cost;
      END IF;
      IF unit_price IS NULL OR NOT (unit_price>=0 AND unit_price<'Infinity') THEN RAISE EXCEPTION 'تكلفة المادة غير صالحة'; END IF;
      INSERT INTO public.service_order_materials(order_id,product_id,warehouse_id,description,quantity,unit_cost)
        VALUES(_id,material.product_id,material.warehouse_id,btrim(material.description),material.quantity,unit_price);
    END LOOP;
    UPDATE public.service_orders SET material_cost=(
      SELECT coalesce(sum(total_cost),0) FROM public.service_order_materials WHERE order_id=_id
    ), has_inventory=EXISTS (SELECT 1 FROM public.service_order_materials WHERE order_id=_id AND product_id IS NOT NULL)
    WHERE id=_id RETURNING * INTO saved;
    IF saved.status='completed' THEN
      new_posting:=gen_random_uuid();
      PERFORM public.service_move_stock(_id,new_posting,-1);
      amount_base:=round(saved.revenue*saved.rate_to_yer,4);
      SELECT round(coalesce(sum(total_cost),0)*saved.rate_to_yer,4),
        round(coalesce(sum(total_cost) FILTER (WHERE product_id IS NOT NULL),0)*saved.rate_to_yer,4)
        INTO materials_base,stock_base FROM public.service_order_materials WHERE order_id=_id;
      direct_base:=round((saved.labor_cost+saved.other_cost)*saved.rate_to_yer,4);
      lines:=jsonb_build_array(jsonb_build_object('code',cash_account,'dr',amount_base),
        jsonb_build_object('code','4195','cr',amount_base),jsonb_build_object('code','5000','dr',stock_base),
        jsonb_build_object('code','1300','cr',stock_base),
        jsonb_build_object('code','5195','dr',materials_base-stock_base),
        jsonb_build_object('code','2195','cr',materials_base-stock_base),
        jsonb_build_object('code','5195','dr',direct_base),
        jsonb_build_object('code','2195','cr',direct_base));
      PERFORM public.service_write_journal(new_posting,saved.number,saved.service_date,false,lines);
      PERFORM public.service_write_cash(saved,new_posting,1);
      UPDATE public.service_orders SET posting_id=new_posting WHERE id=_id;
    END IF;
  END IF;
  INSERT INTO public.service_order_operations(id,order_id,actor_id,request)
  VALUES(_operation_id,_id,actor,request);
  RETURN _id;
END $$;

CREATE FUNCTION public.list_service_orders(_filters jsonb,_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  WITH filtered AS (
    SELECT o.* FROM public.service_orders o
    WHERE (nullif(_filters->>'date_from','') IS NULL OR o.service_date>=(_filters->>'date_from')::date)
      AND (nullif(_filters->>'date_to','') IS NULL OR o.service_date<=(_filters->>'date_to')::date)
      AND (nullif(_filters->>'service_type_id','') IS NULL OR o.service_type_id=(_filters->>'service_type_id')::uuid)
      AND (nullif(_filters->>'status','') IS NULL OR o.status=_filters->>'status')
      AND (nullif(_filters->>'payment_method','') IS NULL OR o.payment_method=_filters->>'payment_method')
      AND (coalesce(position(lower(_filters->>'received_by') IN lower(concat_ws(' ',o.received_by,array_to_string(o.performers,' ')))),0)>0
        OR nullif(_filters->>'received_by','') IS NULL)
      AND (coalesce(position(lower(_filters->>'query') IN lower(concat_ws(' ',o.number,o.service_name,o.notes))),0)>0
        OR nullif(_filters->>'query','') IS NULL)
  ), page AS (
    SELECT * FROM filtered ORDER BY service_date DESC,number DESC OFFSET greatest(0,_page)::bigint*30 LIMIT 30
  )
  SELECT jsonb_build_object(
    'rows',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.service_date DESC,p.number DESC),'[]') FROM page p),
    'count',count(*),
    'revenue_yer',coalesce(sum(revenue*rate_to_yer) FILTER (WHERE status='completed'),0),
    'cost_yer',coalesce(sum((material_cost+labor_cost+other_cost)*rate_to_yer) FILTER (WHERE status='completed'),0),
    'net_yer',coalesce(sum(net_profit*rate_to_yer) FILTER (WHERE status='completed'),0)
  ) FROM filtered
$$;

REVOKE ALL ON FUNCTION public.save_service_type(uuid,text,text,numeric,text,boolean),
  public.list_service_orders(jsonb,integer),public.service_wallet_options(),public.save_service_order(uuid,uuid,integer,jsonb,jsonb),
  public.service_write_journal(uuid,bigint,date,boolean,jsonb),
  public.service_write_cash(public.service_orders,uuid,integer),
  public.service_move_stock(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_service_type(uuid,text,text,numeric,text,boolean),
  public.list_service_orders(jsonb,integer),public.service_wallet_options(),public.save_service_order(uuid,uuid,integer,jsonb,jsonb) TO authenticated;

COMMIT;

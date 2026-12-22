-- The existing invoice/return posting remains the sole source of financial entries.
CREATE TABLE IF NOT EXISTS public.loyalty_program (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  points_per_yer numeric NOT NULL DEFAULT 1 CHECK (points_per_yer BETWEEN 0 AND 1000),
  min_points integer NOT NULL DEFAULT 100 CHECK (min_points > 0),
  yer_per_point numeric NOT NULL DEFAULT .1 CHECK (yer_per_point BETWEEN .0001 AND 1000),
  max_discount_percent numeric NOT NULL DEFAULT 20 CHECK (max_discount_percent BETWEEN 0 AND 100)
);
INSERT INTO public.loyalty_program(id) VALUES(1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.loyalty_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  description text NOT NULL CHECK (length(description) <= 2000),
  points_cost integer NOT NULL CHECK (points_cost > 0),
  type text NOT NULL CHECK (type IN ('discount_fixed','discount_percent','free_product','voucher')),
  value numeric NOT NULL CHECK (value > 0 AND value <= 1000000000 AND (type <> 'discount_percent' OR value <= 100)),
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  kind text NOT NULL CHECK (kind IN ('earn','redeem','return')),
  source_id uuid NOT NULL,
  invoice_id uuid NOT NULL REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  points numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, source_id)
);
CREATE INDEX IF NOT EXISTS loyalty_ledger_customer ON public.loyalty_ledger(customer_id);
CREATE INDEX IF NOT EXISTS loyalty_ledger_invoice ON public.loyalty_ledger(invoice_id);
CREATE TABLE IF NOT EXISTS public.loyalty_draft_rewards (
  invoice_id uuid PRIMARY KEY REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  reward_id uuid NOT NULL REFERENCES public.loyalty_rewards(id) ON DELETE RESTRICT
);

ALTER TABLE public.loyalty_program ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_draft_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.loyalty_program, public.loyalty_rewards, public.loyalty_ledger, public.loyalty_draft_rewards FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.loyalty_program TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_rewards TO authenticated;

DROP POLICY IF EXISTS loyalty_program_read ON public.loyalty_program;
CREATE POLICY loyalty_program_read ON public.loyalty_program FOR SELECT TO authenticated USING (
  public.employee_can((select auth.uid()),'pages','loyalty') OR public.employee_can((select auth.uid()),'pages','sales'));
DROP POLICY IF EXISTS loyalty_program_manage ON public.loyalty_program;
CREATE POLICY loyalty_program_manage ON public.loyalty_program FOR UPDATE TO authenticated
  USING (public.employee_can((select auth.uid()),'pages','loyalty') AND public.employee_can((select auth.uid()),'actions','settings.manage'))
  WITH CHECK (public.employee_can((select auth.uid()),'pages','loyalty') AND public.employee_can((select auth.uid()),'actions','settings.manage'));
DROP POLICY IF EXISTS loyalty_rewards_read ON public.loyalty_rewards;
CREATE POLICY loyalty_rewards_read ON public.loyalty_rewards FOR SELECT TO authenticated USING (
  public.employee_can((select auth.uid()),'pages','loyalty') OR (active AND public.employee_can((select auth.uid()),'pages','sales')));
DROP POLICY IF EXISTS loyalty_rewards_manage ON public.loyalty_rewards;
CREATE POLICY loyalty_rewards_manage ON public.loyalty_rewards FOR ALL TO authenticated
  USING (public.employee_can((select auth.uid()),'pages','loyalty') AND public.employee_can((select auth.uid()),'actions','settings.manage'))
  WITH CHECK (public.employee_can((select auth.uid()),'pages','loyalty') AND public.employee_can((select auth.uid()),'actions','settings.manage'));

CREATE OR REPLACE FUNCTION public.loyalty_balance(_customer_id uuid)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (
    public.employee_can(auth.uid(),'pages','loyalty') OR
    (public.employee_can(auth.uid(),'pages','customers') AND public.employee_can(auth.uid(),'pages','sales'))
  ) THEN RAISE EXCEPTION 'غير مصرح بعرض نقاط الولاء' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(sum(points),0) FROM public.loyalty_ledger WHERE customer_id = _customer_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_loyalty_draft_reward(_invoice_id uuid, _reward_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sale public.sales_invoices%ROWTYPE;
BEGIN
  IF NOT public.employee_can(auth.uid(),'pages','sales') OR NOT public.employee_can(auth.uid(),'actions','sales.post')
    THEN RAISE EXCEPTION 'غير مصرح باستخدام النقاط' USING ERRCODE='42501'; END IF;
  SELECT * INTO sale FROM public.sales_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND OR sale.status <> 'draft' OR sale.created_by IS DISTINCT FROM auth.uid() OR sale.customer_id IS NULL
    THEN RAISE EXCEPTION 'اختر عميلًا في مسودة البيع الخاصة بك'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.loyalty_rewards WHERE id=_reward_id AND active AND type IN ('discount_fixed','discount_percent'))
    THEN RAISE EXCEPTION 'مكافأة الخصم غير متاحة'; END IF;
  INSERT INTO public.loyalty_draft_rewards(invoice_id,reward_id) VALUES (_invoice_id,_reward_id)
    ON CONFLICT (invoice_id) DO UPDATE SET reward_id=excluded.reward_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_loyalty_sale()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE config public.loyalty_program%ROWTYPE; reward public.loyalty_rewards%ROWTYPE;
  reward_id uuid; balance numeric; basis numeric; discount numeric; items_tax numeric; points_earned numeric;
BEGIN
  IF NEW.status <> 'posted' OR (TG_OP = 'UPDATE' AND OLD.status = 'posted') THEN RETURN NEW; END IF;
  SELECT r.reward_id INTO reward_id FROM public.loyalty_draft_rewards r WHERE r.invoice_id = NEW.id;
  SELECT * INTO config FROM public.loyalty_program WHERE id=1;
  IF NEW.customer_id IS NULL OR NOT config.enabled THEN
    IF reward_id IS NOT NULL THEN RAISE EXCEPTION 'برنامج الولاء غير متاح لهذه الفاتورة'; END IF;
    RETURN NEW;
  END IF;

  -- All changes affecting the same wallet serialize on its existing customer row.
  PERFORM 1 FROM public.customers WHERE id = NEW.customer_id FOR UPDATE;
  IF reward_id IS NOT NULL THEN
    SELECT * INTO reward FROM public.loyalty_rewards WHERE id=reward_id AND active;
    SELECT coalesce(sum(points),0) INTO balance FROM public.loyalty_ledger WHERE customer_id=NEW.customer_id;
    SELECT coalesce(sum(greatest(0,quantity * unit_price_yer - line_discount_yer)),0)
      INTO basis FROM public.sales_items WHERE invoice_id=NEW.id;
    discount := least(
      CASE reward.type WHEN 'discount_fixed' THEN reward.value WHEN 'discount_percent' THEN basis * reward.value / 100 END,
      basis * config.max_discount_percent / 100,
      reward.points_cost * config.yer_per_point);
    IF reward.id IS NULL OR reward.type NOT IN ('discount_fixed','discount_percent')
      OR reward.points_cost < config.min_points OR reward.points_cost > balance
      OR NEW.currency_code <> 'YER' OR round(discount,2) <= 0
      OR NEW.discount_yer <> round(discount,2)
      THEN RAISE EXCEPTION 'تعذر استبدال النقاط: راجع الرصيد والخصم والمكافأة'; END IF;
    INSERT INTO public.loyalty_ledger(kind,source_id,invoice_id,customer_id,points)
      VALUES ('redeem',NEW.id,NEW.id,NEW.customer_id,-reward.points_cost) ON CONFLICT DO NOTHING;
  END IF;
  SELECT coalesce(sum(line_tax_yer),0) INTO items_tax FROM public.sales_items WHERE invoice_id=NEW.id;
  points_earned := floor(greatest(0, NEW.total_yer - NEW.tax_yer - items_tax) * config.points_per_yer);
  IF points_earned > 0 THEN
    INSERT INTO public.loyalty_ledger(kind,source_id,invoice_id,customer_id,points)
      VALUES ('earn',NEW.id,NEW.id,NEW.customer_id,points_earned) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_loyalty_return()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sale public.sales_invoices%ROWTYPE; cumulative numeric; target numeric; applied numeric; amount numeric; earned numeric; redeemed numeric;
BEGIN
  IF NEW.status <> 'posted' OR (TG_OP = 'UPDATE' AND OLD.status = 'posted') OR NEW.invoice_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO sale FROM public.sales_invoices WHERE id=NEW.invoice_id;
  IF NOT FOUND OR sale.customer_id IS NULL OR sale.total_yer <= 0 THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.customers WHERE id = sale.customer_id FOR UPDATE;
  SELECT coalesce(sum(points) FILTER (WHERE kind='earn'),0), -coalesce(sum(points) FILTER (WHERE kind='redeem'),0),
    coalesce(sum(points) FILTER (WHERE kind='return'),0)
    INTO earned, redeemed, applied FROM public.loyalty_ledger WHERE invoice_id=sale.id;
  IF earned=0 AND redeemed=0 THEN RETURN NEW; END IF;
  SELECT coalesce(sum(total_yer),0) INTO cumulative FROM public.sales_returns WHERE invoice_id=sale.id AND status='posted';
  target := least(1,greatest(0,cumulative/sale.total_yer));
  amount := floor(redeemed*target) - floor(earned*target) - applied;
  INSERT INTO public.loyalty_ledger(kind,source_id,invoice_id,customer_id,points)
    VALUES ('return',NEW.id,sale.id,sale.customer_id,amount) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_loyalty_sale(), public.record_loyalty_return() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.loyalty_balance(uuid), public.set_loyalty_draft_reward(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.loyalty_balance(uuid), public.set_loyalty_draft_reward(uuid,uuid) TO authenticated;
DROP TRIGGER IF EXISTS loyalty_on_sale ON public.sales_invoices;
CREATE TRIGGER loyalty_on_sale AFTER UPDATE OF status ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.record_loyalty_sale();
DROP TRIGGER IF EXISTS loyalty_on_return ON public.sales_returns;
CREATE TRIGGER loyalty_on_return AFTER INSERT OR UPDATE OF status ON public.sales_returns
  FOR EACH ROW EXECUTE FUNCTION public.record_loyalty_return();

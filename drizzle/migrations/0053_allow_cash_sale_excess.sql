-- Keep the existing draft and journal implementations, including permissions,
-- pricing rules, and historical cost logic. Abort if the known clauses drift.
DO $migration$
DECLARE
  draft regprocedure;
  def text;
  patched text;
  cap text := $pattern$IF _paid_amount \* _rate_to_yer > greatest\(0, subtotal-coalesce\(_discount_yer,0\)\+coalesce\(_tax_yer,0\)\) THEN\s+RAISE EXCEPTION 'المبلغ المدفوع أكبر من إجمالي الفاتورة';\s+END IF;$pattern$;
BEGIN
  FOR draft IN
    SELECT oid::regprocedure FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND proname IN ('save_sale_draft', 'save_sale_draft_base')
  LOOP
    def := pg_get_functiondef(draft);
    IF position('IF NOT (_affects_drawer IS TRUE' IN def) > 0 THEN CONTINUE; END IF;
    IF substring(def FROM cap) IS NOT NULL THEN
      patched := replace(def, substring(def FROM cap),
        replace(substring(def FROM cap), 'IF _paid_amount',
          $sql$IF NOT (_affects_drawer IS TRUE AND coalesce(_payment_method, '') IN ('cash', 'نقدي')) AND _paid_amount$sql$));
      EXECUTE patched;
    ELSIF position('المبلغ المدفوع أكبر من إجمالي الفاتورة' IN def) > 0 THEN
      RAISE EXCEPTION 'Review the deployed payment validation in %', draft;
    END IF;
  END LOOP;

  def := pg_get_functiondef('public.trg_journal_sale()'::regprocedure);
  IF position($sql$'4100'$sql$ IN def) = 0 THEN
    patched := replace(def, 'paid:=least(tot,coalesce(NEW.paid_amount,0)*coalesce(NEW.exchange_rate_to_yer,1));',
      'paid:=greatest(0,coalesce(NEW.paid_amount,0)*coalesce(NEW.exchange_rate_to_yer,1));');
    IF patched = def OR position($sql$'dr',tot-paid$sql$ IN patched) = 0
       OR position($sql$jsonb_build_object('code','4000','cr',tot),$sql$ IN patched) = 0 THEN
      RAISE EXCEPTION 'Review the deployed sales journal before enabling cash excess';
    END IF;
    patched := replace(patched, $sql$'dr',tot-paid$sql$, $sql$'dr',greatest(0,tot-paid)$sql$);
    patched := replace(patched, $sql$jsonb_build_object('code','4000','cr',tot),$sql$,
      $sql$jsonb_build_object('code','4000','cr',tot),
      jsonb_build_object('code','4100','cr',greatest(0,paid-tot)),$sql$);
    EXECUTE patched;
  END IF;
END;
$migration$;

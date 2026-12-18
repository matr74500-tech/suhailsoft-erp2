-- Extend the existing cash-only rule for the payment names used by sales.tsx.
-- Keep the amount cap for electronic and mixed payments.
DO $migration$
DECLARE
  draft regprocedure;
  def text;
  old_rule text := $rule$coalesce(_payment_method, '') IN ('cash', 'نقدي')$rule$;
  new_rule text := $rule$(coalesce(_payment_method, '') = 'cash' OR position('نقدي' IN coalesce(_payment_method, '')) > 0 OR _payment_method LIKE 'سعودي%')$rule$;
  matched integer := 0;
BEGIN
  FOR draft IN
    SELECT oid::regprocedure FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname IN ('save_sale_draft', 'save_sale_draft_base')
  LOOP
    def := pg_get_functiondef(draft);
    IF position(new_rule IN def) > 0 THEN
      matched := matched + 1;
    ELSIF position(old_rule IN def) > 0 THEN
      EXECUTE replace(def, old_rule, new_rule);
      matched := matched + 1;
    ELSIF position('المبلغ المدفوع أكبر من إجمالي الفاتورة' IN def) > 0 THEN
      RAISE EXCEPTION 'Apply 0053 and review the payment validation in %', draft;
    END IF;
  END LOOP;
  IF matched = 0 THEN
    RAISE EXCEPTION 'No recognized cash overpayment rule found; review the deployed schema';
  END IF;
END;
$migration$;

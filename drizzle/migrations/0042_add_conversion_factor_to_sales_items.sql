-- Do not guess factors on historical sales. Review historical non-base units separately.
ALTER TABLE public.sales_items ADD COLUMN IF NOT EXISTS conversion_factor numeric CHECK (conversion_factor > 0);
COMMENT ON COLUMN public.sales_items.conversion_factor IS 'Base units per sold unit at posting';

-- Cost and shelf details must not be exposed through sales_items SELECT *.
CREATE TABLE IF NOT EXISTS public.sale_line_snapshots (
  line_id uuid PRIMARY KEY REFERENCES public.sales_items(id) ON DELETE CASCADE,
  unit_cost numeric NOT NULL,
  shelf text
);
ALTER TABLE public.sale_line_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sale_line_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT (line_id,shelf) ON public.sale_line_snapshots TO authenticated;
DROP POLICY IF EXISTS sale_shelf_read ON public.sale_line_snapshots;
CREATE POLICY sale_shelf_read ON public.sale_line_snapshots FOR SELECT TO authenticated USING (
  public.employee_can(auth.uid(),'fields','shelf') AND public.employee_can(auth.uid(),'fields','quantity')
  AND EXISTS (SELECT 1 FROM public.sales_items i WHERE i.id=line_id)
);

-- Patch only the known stock calculation; preserve payment extensions. Stop on schema drift.
DO $patch$
DECLARE
  def text := pg_get_functiondef('public.post_sale(uuid)'::regprocedure);
  anchor text := 'FOR line IN SELECT si.product_id,coalesce(si.warehouse_id,inv.warehouse_id)';
  factor text := 'coalesce((SELECT u.factor FROM public.product_units u WHERE u.product_id=si.product_id AND u.unit_name=si.unit_name AND u.factor>0 LIMIT 1),1)';
BEGIN
  IF position('INSERT INTO public.sale_line_snapshots' IN def)>0 THEN RETURN; END IF;
  IF position(anchor IN def)=0 OR position(factor IN def)=0 THEN
    RAISE EXCEPTION 'Review deployed post_sale stock logic before applying 0042';
  END IF;
  def := replace(def,factor,'si.conversion_factor');
  EXECUTE replace(def,anchor,$body$
    UPDATE public.sales_items si SET conversion_factor=coalesce((SELECT u.factor FROM public.product_units u WHERE u.product_id=si.product_id AND u.unit_name=si.unit_name AND u.factor>0 LIMIT 1),1)
    WHERE si.invoice_id=inv.id;
    INSERT INTO public.sale_line_snapshots(line_id,unit_cost,shelf)
    SELECT si.id,si.conversion_factor*public.journal_unit_cost(si.product_id,NULL),
      coalesce((SELECT string_agg(ss.shelf,'، ' ORDER BY ss.shelf) FROM public.shelf_stock ss
        WHERE ss.product_id=si.product_id AND ss.warehouse_id=coalesce(si.warehouse_id,inv.warehouse_id)
        AND ss.quantity>0), CASE WHEN p.warehouse_id=coalesce(si.warehouse_id,inv.warehouse_id) THEN p.shelf END)
    FROM public.sales_items si JOIN public.products p ON p.id=si.product_id WHERE si.invoice_id=inv.id;
  $body$ || anchor);
END $patch$;

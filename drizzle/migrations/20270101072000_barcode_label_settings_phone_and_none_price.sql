-- Fix barcode_label_settings save error with price_source = 'none' and add optional phone line.
-- Ensures a single canonical save_barcode_label_settings signature (no overloaded duplicates).

ALTER TABLE public.barcode_label_settings
  ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '';

DROP POLICY IF EXISTS "read barcode label settings" ON public.barcode_label_settings;
CREATE POLICY "read barcode label settings"
  ON public.barcode_label_settings
  FOR SELECT
  TO authenticated
  USING (
    public.employee_can(auth.uid(), 'pages', 'settings')
    OR public.employee_can(auth.uid(), 'pages', 'labels')
    OR public.employee_can(auth.uid(), 'pages', 'barcode_labels')
  );

DROP FUNCTION IF EXISTS public.save_barcode_label_settings(
  text, text, text, text, numeric, text, boolean, boolean, boolean, numeric, numeric, numeric, text
);

CREATE OR REPLACE FUNCTION public.save_barcode_label_settings(
  _shop_name text,
  _product_name_field text,
  _price_source text,
  _price_category text,
  _custom_price numeric,
  _title text,
  _show_logo boolean,
  _show_barcode_image boolean,
  _show_qr_code boolean,
  _label_width_mm numeric,
  _label_height_mm numeric,
  _labels_per_page numeric,
  _printer_type text,
  _phone text DEFAULT ''
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_price_category text;
  v_custom_price numeric;
  v_printer_type text;
  v_shop_name text;
  v_title text;
  v_phone text;
BEGIN
  IF (
    NOT public.employee_can(auth.uid(), 'pages', 'settings')
    AND NOT public.employee_can(auth.uid(), 'pages', 'barcode_labels')
  ) OR (
    NOT public.employee_can(auth.uid(), 'actions', 'settings.manage')
    AND NOT public.employee_can(auth.uid(), 'actions', 'barcode_labels.manage')
  ) THEN
    RAISE EXCEPTION 'غير مصرح بتعديل إعدادات ملصقات الباركود';
  END IF;

  IF _product_name_field NOT IN ('name', 'code', 'model_no') THEN
    RAISE EXCEPTION 'حقل اسم الصنف غير صالح';
  END IF;

  IF _price_source NOT IN ('category', 'manual', 'none') THEN
    RAISE EXCEPTION 'مصدر السعر غير صالح';
  END IF;

  v_printer_type := nullif(btrim(coalesce(_printer_type, '')), '');
  IF v_printer_type IS NOT NULL AND v_printer_type NOT IN ('thermal', 'a4', 'a5', 'pos', 'none') THEN
    RAISE EXCEPTION 'نوع الطابعة غير صالح';
  END IF;

  IF _price_source = 'none' THEN
    v_price_category := NULL;
    v_custom_price := NULL;
  ELSE
    v_price_category := nullif(btrim(coalesce(_price_category, '')), '');
    IF v_price_category IS NOT NULL
      AND v_price_category NOT IN ('price_special', 'price', 'price_half', 'price_wholesale', 'price_bulk')
    THEN
      RAISE EXCEPTION 'فئة السعر غير صالحة';
    END IF;

    v_custom_price := _custom_price;
    IF v_custom_price IS NOT NULL AND v_custom_price < 0 THEN
      RAISE EXCEPTION 'السعر اليدوي غير صالح';
    END IF;
  END IF;

  IF _label_width_mm IS NULL OR _label_width_mm <= 0 THEN
    RAISE EXCEPTION 'عرض الملصق غير صالح';
  END IF;
  IF _label_height_mm IS NULL OR _label_height_mm <= 0 THEN
    RAISE EXCEPTION 'ارتفاع الملصق غير صالح';
  END IF;
  IF _labels_per_page IS NULL OR _labels_per_page < 1 OR _labels_per_page > 100 THEN
    RAISE EXCEPTION 'عدد الملصقات في الصفحة غير صالح';
  END IF;

  v_shop_name := coalesce(_shop_name, '');
  v_title := coalesce(_title, '');
  v_phone := btrim(coalesce(_phone, ''));

  INSERT INTO public.barcode_label_settings (
    singleton,
    shop_name,
    phone,
    product_name_field,
    price_source,
    price_category,
    custom_price,
    title,
    show_logo,
    show_barcode_image,
    show_qr_code,
    label_width_mm,
    label_height_mm,
    labels_per_page,
    printer_type,
    updated_at
  ) VALUES (
    true,
    v_shop_name,
    v_phone,
    _product_name_field,
    _price_source,
    v_price_category,
    v_custom_price,
    v_title,
    coalesce(_show_logo, true),
    coalesce(_show_barcode_image, true),
    coalesce(_show_qr_code, false),
    _label_width_mm,
    _label_height_mm,
    _labels_per_page,
    v_printer_type,
    now()
  )
  ON CONFLICT (singleton) DO UPDATE SET
    shop_name = excluded.shop_name,
    phone = excluded.phone,
    product_name_field = excluded.product_name_field,
    price_source = excluded.price_source,
    price_category = excluded.price_category,
    custom_price = excluded.custom_price,
    title = excluded.title,
    show_logo = excluded.show_logo,
    show_barcode_image = excluded.show_barcode_image,
    show_qr_code = excluded.show_qr_code,
    label_width_mm = excluded.label_width_mm,
    label_height_mm = excluded.label_height_mm,
    labels_per_page = excluded.labels_per_page,
    printer_type = excluded.printer_type,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.save_barcode_label_settings(
  text, text, text, text, numeric, text, boolean, boolean, boolean, numeric, numeric, numeric, text, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_barcode_label_settings(
  text, text, text, text, numeric, text, boolean, boolean, boolean, numeric, numeric, numeric, text, text
) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Customer notification templates use the existing scoped sharing lookup, with a
-- separate write operation from the four document sharing configurations.
ALTER TABLE public.share_settings DROP CONSTRAINT IF EXISTS share_settings_document_type_check;
ALTER TABLE public.share_settings ADD CONSTRAINT share_settings_document_type_check
  CHECK (document_type IN (
    'invoice', 'receipt', 'voucher', 'quote',
    'whatsapp_notifications', 'email_notifications', 'sms_notifications'
  ));

CREATE OR REPLACE FUNCTION public.save_customer_notification_settings(_channels jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  channel record;
BEGIN
  IF NOT coalesce(public.employee_can(auth.uid(), 'pages', 'settings'), false)
    OR NOT coalesce(public.employee_can(auth.uid(), 'actions', 'settings.manage'), false) THEN
    RAISE EXCEPTION 'غير مصرح بتعديل إعدادات إشعارات العملاء' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(_channels) IS DISTINCT FROM 'object' OR _channels = '{}'::jsonb THEN
    RAISE EXCEPTION 'إعدادات قنوات الإشعارات غير صالحة' USING ERRCODE = '22023';
  END IF;

  FOR channel IN SELECT key, value FROM jsonb_each(_channels) ORDER BY key LOOP
    IF channel.key NOT IN ('whatsapp_notifications', 'email_notifications', 'sms_notifications')
      OR jsonb_typeof(channel.value) IS DISTINCT FROM 'object'
      OR channel.value = '{}'::jsonb THEN
      RAISE EXCEPTION 'قناة الإشعارات غير صالحة' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1 FROM jsonb_each(channel.value) AS event
      WHERE event.key NOT IN ('sale_posted', 'sale_returned', 'sale_cancelled',
        'voucher_posted', 'payment_received', 'order_ready')
        OR jsonb_typeof(event.value -> 'enabled') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(event.value -> 'template') IS DISTINCT FROM 'string'
    ) THEN
      RAISE EXCEPTION 'قالب الإشعار غير صالح' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.share_settings (document_type, share_methods, auto_share, require_confirmation)
    VALUES (
      channel.key, channel.value,
      EXISTS (SELECT 1 FROM jsonb_each(channel.value) AS event WHERE event.value -> 'enabled' = 'true'::jsonb),
      false
    )
    ON CONFLICT (document_type) DO UPDATE SET share_methods = excluded.share_methods,
      auto_share = excluded.auto_share, updated_at = now();
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.save_customer_notification_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_customer_notification_settings(jsonb) TO authenticated;

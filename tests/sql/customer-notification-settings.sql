BEGIN;
INSERT INTO auth.users(id, email, raw_user_meta_data) VALUES
  ('80000000-0000-4000-8000-000000000001', 'settings-admin@example.invalid', '{}'),
  ('80000000-0000-4000-8000-000000000002', 'settings-reader@example.invalid', '{}');
INSERT INTO public.user_roles(user_id, role) VALUES ('80000000-0000-4000-8000-000000000001', 'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.employee_permissions(user_id, pages, actions)
VALUES ('80000000-0000-4000-8000-000000000002', ARRAY['settings'], ARRAY[]::text[]);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '80000000-0000-4000-8000-000000000002', true);
DO $$
BEGIN
  PERFORM public.save_customer_notification_settings('{"email_notifications":{"sale_posted":{"enabled":true,"template":"untested"}}}');
  RAISE EXCEPTION 'user with read access wrote a template';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
SELECT set_config('request.jwt.claim.sub', '80000000-0000-4000-8000-000000000001', true);
SELECT public.save_customer_notification_settings('{"whatsapp_notifications":{"sale_posted":{"enabled":false,"template":"Test WA"}},"email_notifications":{"sale_posted":{"enabled":false,"template":"Test email"}},"sms_notifications":{"sale_posted":{"enabled":true,"template":"Test SMS"}}}');
SELECT public.save_share_settings('invoice', false, '["email"]', 'Original document shape', true);
SELECT public.save_system_timezone('Asia/Aden', false, false, 'YYYY-MM-DD', 'hh:mm A');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.share_settings WHERE document_type IN ('whatsapp_notifications','email_notifications','sms_notifications')) <> 3
    OR NOT EXISTS (SELECT 1 FROM public.share_settings WHERE document_type = 'sms_notifications' AND share_methods->'sale_posted'->>'template' = 'Test SMS' AND auto_share)
    OR NOT EXISTS (SELECT 1 FROM public.share_settings WHERE document_type = 'email_notifications' AND NOT auto_share)
    OR NOT EXISTS (SELECT 1 FROM public.share_settings WHERE document_type = 'invoice' AND share_methods = '["email"]'::jsonb)
    OR NOT EXISTS (SELECT 1 FROM public.system_timezone WHERE id = 1 AND time_format = 'hh:mm A' AND NOT use_24h_format AND NOT auto_detect)
  THEN RAISE EXCEPTION 'persisted settings differ from the requested settings'; END IF;
  BEGIN
    PERFORM public.save_customer_notification_settings('{"email_notifications":{"sale_posted":{"enabled":true,"template":"unexpected"}},"sms_notifications":{"sale_posted":{"enabled":"bad","template":"bad"}}}');
    RAISE EXCEPTION 'malformed settings were accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF (SELECT auto_share FROM public.share_settings WHERE document_type = 'email_notifications')
  THEN RAISE EXCEPTION 'email changed despite the invalid SMS payload'; END IF;
  IF has_function_privilege('anon', 'public.save_customer_notification_settings(jsonb)', 'execute')
  THEN RAISE EXCEPTION 'anonymous RPC write is allowed'; END IF;
END $$;
ROLLBACK;

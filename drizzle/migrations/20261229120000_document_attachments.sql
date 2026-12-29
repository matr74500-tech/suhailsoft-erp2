-- Migration: Document attachments table & storage bucket for invoices, vouchers, expenses, purchases, returns, and journal entries.
-- Safe additive migration: does not alter or drop existing tables or permissions.

CREATE TABLE IF NOT EXISTS public.document_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (
    entity_type IN (
      'sales_invoice',
      'purchase_invoice',
      'sales_return',
      'voucher',
      'expense',
      'journal_entry',
      'customer',
      'supplier',
      'general'
    )
  ),
  entity_id text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 15728640),
  storage_path text,
  data_url text,
  caption text,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_attachments_entity_idx
  ON public.document_attachments (entity_type, entity_id, created_at DESC);

ALTER TABLE public.document_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read document attachments"
  ON public.document_attachments;
CREATE POLICY "Authenticated users can read document attachments"
  ON public.document_attachments
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can insert document attachments"
  ON public.document_attachments;
CREATE POLICY "Authenticated users can insert document attachments"
  ON public.document_attachments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (uploaded_by IS NULL OR uploaded_by = auth.uid())
  );

DROP POLICY IF EXISTS "Owner or admin can delete document attachments"
  ON public.document_attachments;
CREATE POLICY "Owner or admin can delete document attachments"
  ON public.document_attachments
  FOR DELETE
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.role = 'admin'
    )
  );

-- Private storage bucket for uploaded document images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'document-attachments',
  'document-attachments',
  false,
  12582912,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated read document-attachments bucket"
  ON storage.objects;
CREATE POLICY "Authenticated read document-attachments bucket"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'document-attachments');

DROP POLICY IF EXISTS "Authenticated upload document-attachments bucket"
  ON storage.objects;
CREATE POLICY "Authenticated upload document-attachments bucket"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'document-attachments');

DROP POLICY IF EXISTS "Owner or admin delete document-attachments bucket"
  ON storage.objects;
CREATE POLICY "Owner or admin delete document-attachments bucket"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'document-attachments'
    AND (
      owner = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_roles.user_id = auth.uid()
          AND user_roles.role = 'admin'
      )
    )
  );

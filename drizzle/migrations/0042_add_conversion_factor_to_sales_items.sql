-- Add conversion_factor to sales_items for unit conversion (e.g., drzen->single unit)
ALTER TABLE public.sales_items ADD COLUMN IF NOT EXISTS conversion_factor numeric NOT NULL DEFAULT 1 COMMENT 'Factor to convert sold quantity to base unit (e.g., 12 for drzen->single, 1 for direct sales)';

-- Add bill_status column to partner_bills: 'unpaid' (default), 'in_progress', 'paid'
-- Migrate existing is_billed=true to 'paid', is_billed=false to 'unpaid'
ALTER TABLE partner_bills ADD COLUMN IF NOT EXISTS bill_status text NOT NULL DEFAULT 'unpaid';

UPDATE partner_bills SET bill_status = 'paid' WHERE is_billed = true;
UPDATE partner_bills SET bill_status = 'unpaid' WHERE is_billed = false;

-- Add product_sku column for snapshot of SKU at time of bill creation
ALTER TABLE partner_bills ADD COLUMN IF NOT EXISTS product_sku text;

/*
# Add inactive reason columns to products and product_variants

1. New Columns
- `products.inactive_reason` (text, nullable) — stores the reason a product was deactivated (e.g. "สินค้าหมด", "เลิกขาย"). NULL when product is active.
- `product_variants.inactive_reason` (text, nullable) — stores the reason a variant was deactivated. NULL when variant is active.

2. Purpose
- When a user toggles a product or variant off, the UI now prompts for a reason. That reason is saved here and displayed as a badge/tooltip so staff know why an item is unavailable.
- When the item is toggled back on, the reason is cleared (set to NULL).

3. Security
- No RLS policy changes. Existing policies on both tables already allow authenticated users with stock access to UPDATE.
- No new tables, no new policies.

4. Notes
- Both columns are nullable and default to NULL, so existing rows are unaffected.
- Idempotent: uses DO $$ ... IF NOT EXISTS ... END $$ to avoid duplicate column errors on re-run.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'inactive_reason') THEN
    ALTER TABLE products ADD COLUMN inactive_reason text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'product_variants' AND column_name = 'inactive_reason') THEN
    ALTER TABLE product_variants ADD COLUMN inactive_reason text;
  END IF;
END $$;
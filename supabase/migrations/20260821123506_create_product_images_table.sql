/*
# Create product_images table

## Purpose
Support multiple images per product and per lot, with sort ordering.
Enables image carousels in stock views and per-lot image differentiation.

## Security
- Public read (anyone can view product images)
- Authenticated users can insert/update/delete
*/

CREATE TABLE IF NOT EXISTS product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE CASCADE,
  lot_id uuid REFERENCES lots(id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images (product_id);
CREATE INDEX IF NOT EXISTS idx_product_images_lot ON product_images (lot_id) WHERE lot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_product_images_sort ON product_images (product_id, sort_order);

ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_images_select" ON product_images FOR SELECT
  TO anon, authenticated USING (true);

CREATE POLICY "product_images_insert" ON product_images FOR INSERT
  TO authenticated WITH CHECK (true);

CREATE POLICY "product_images_update" ON product_images FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "product_images_delete" ON product_images FOR DELETE
  TO authenticated USING (true);

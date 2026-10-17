/*
# Add adjusts_stock column to stock_movements

1. Purpose
   - Adds a boolean column `adjusts_stock` to the `stock_movements` table.
   - When `true`, the movement actually modifies lot/product stock quantities (existing behavior).
   - When `false`, the movement is logged in history only and does NOT change stock levels.
   - Defaults to `true` so all existing rows are treated as stock-adjusting (backwards compatible).

2. Schema changes
   - `stock_movements.adjusts_stock` (boolean, NOT NULL, default true)

3. Security
   - No RLS policy changes needed — the column is accessible under existing policies.
*/

ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS adjusts_stock boolean NOT NULL DEFAULT true;
